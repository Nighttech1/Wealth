from datetime import date, datetime
from decimal import Decimal
from typing import Annotated
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, ValidationError

from app.db import db_connection
from app.user_context import get_or_create_default_user_id
from .model import Terms, annuity, portfolios, project, shift
from .snapshot import capture

router = APIRouter(prefix="/api/v1/director/forecasts", tags=["forecast"])


def today():
    return datetime.now(ZoneInfo("Europe/Moscow")).date()


class Create(Terms):
    request_id: UUID = Field(default_factory=uuid4)


def save(owner, key, terms):
    payload = terms.model_dump(mode="json", exclude={"request_id"})
    with db_connection() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (str(key),))
        existing = conn.execute("SELECT terms FROM wealth_forecasts WHERE user_id=%s AND id=%s", (owner,key)).fetchone()
        if existing:
            if Terms.model_validate(existing[0]).model_dump(mode="json") != payload:
                raise HTTPException(409, "Этот идентификатор уже использован для другого сценария")
        else:
            day = today()
            if not day <= terms.event <= shift(day, 1200):
                raise HTTPException(422, "Выберите дату изменения между сегодняшним днём и ближайшими 100 годами")
            snapshot = capture(owner, day)
            if terms.funding_id and not any(p["id"] == terms.funding_id for p in portfolios(snapshot)):
                raise HTTPException(422, "Портфель оплаты отсутствует в текущем снимке. Обновите список.")
            conn.execute("INSERT INTO wealth_forecasts(user_id,id,terms,snapshot) VALUES (%s,%s,%s,%s)",
                         (owner,key,Jsonb(payload),Jsonb(snapshot)))
    return {"id": str(key), "url": f"/scenarios/compare?forecast={key}", "terms": payload}


@router.post("", status_code=201)
def create(body: Create):
    return save(get_or_create_default_user_id(), body.request_id, body)


@router.get("")
def index():
    with db_connection() as conn:
        rows = conn.execute("""SELECT id,terms,snapshot->>'start' FROM wealth_forecasts
            WHERE user_id=%s ORDER BY created_at,id""", (get_or_create_default_user_id(),)).fetchall()
    return [dict(id=str(i), terms=t, start=s) for i,t,s in rows]


@router.get("/portfolios")
def funding_options():
    return portfolios(capture(get_or_create_default_user_id(), today()))


Rate = Annotated[Decimal, Field(ge=-99, le=100, decimal_places=4)]


class AssumptionsPatch(BaseModel):
    rates: dict[str, Rate] = Field(default_factory=dict)
    budget_id: str | None = Field(default=None, min_length=1, max_length=250)


@router.patch("/assumptions")
def update_assumptions(body: AssumptionsPatch):
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        conn.execute("""INSERT INTO wealth_forecast_assumptions(user_id,rates,budget_id)
            VALUES (%s,%s,COALESCE(%s,'budget')) ON CONFLICT(user_id) DO UPDATE
            SET rates=wealth_forecast_assumptions.rates || excluded.rates,
                budget_id=COALESCE(%s,wealth_forecast_assumptions.budget_id)""",
            (owner, Jsonb({key:str(value) for key,value in body.rates.items()}), body.budget_id, body.budget_id))
    return {"saved": True}


class Selection(BaseModel):
    ids: list[UUID] = Field(min_length=1)
    baseline: bool = False
    through_payoff: bool = False
    income: Decimal | None = Field(default=None, ge=0, le=10**12)
    expense: Decimal | None = Field(default=None, ge=0, le=10**12)


def results(owner, selection):
    with db_connection() as conn:
        rows = conn.execute("""SELECT id,terms,snapshot FROM wealth_forecasts WHERE user_id=%s AND id=ANY(%s)
                            ORDER BY created_at,id""", (owner, selection.ids)).fetchall()
        prefs = conn.execute("SELECT rates,budget_id FROM wealth_forecast_assumptions WHERE user_id=%s",
                             (owner,)).fetchone() or ({}, "budget")
    if len(rows) != len(set(selection.ids)):
        raise HTTPException(404, "Сценарий недоступен")
    scenarios = [(str(i), Terms.model_validate(t)) for i,t,_ in rows]
    required = {t.funding_id for _,t in scenarios if t.funding_id}
    first_event = min(t.event for _,t in scenarios)
    snapshot = next((s for _,_,s in rows if date.fromisoformat(s["start"]) <= first_event
                     and required.issubset({p["id"] for p in portfolios(s)})), None)
    if snapshot is None:
        raise HTTPException(422, "Нет общего стартового снимка с выбранными портфелями до первой сделки. Создайте варианты заново.")
    accounts = portfolios(snapshot)
    rates = {key:Decimal(value) for key,value in prefs[0].items()
             if key in {p["id"] for p in accounts} and not key.startswith("legacy:")}
    budget_id = prefs[1]
    if budget_id != "budget" and budget_id not in {p["id"] for p in accounts}:
        budget_id = "budget"
        snapshot["warnings"].append("Портфель для свободных денег отсутствует в снимке. Поток показан отдельно в бюджете.")
    start = date.fromisoformat(snapshot["start"])
    for flow in ("income", "expense"):
        value = getattr(selection, flow)
        if value is not None:
            for plan in snapshot["plans"].values():
                plan.pop(flow, None)
            snapshot["plans"].setdefault(start.isoformat()[:7], {})[flow] = {"Введено вручную":str(value)}
            word = "доходов" if flow == "income" else "расходов"
            snapshot["warnings"] = [s for s in snapshot["warnings"] if not s.startswith(f"Нет плана {word}")]
    end = max(shift(t.event, max(120, t.years * 12 if selection.through_payoff and t.financed else 0))
              for _,t in scenarios)
    variants = [(i, t.name, t) for i,t in scenarios]
    if selection.baseline:
        variants.insert(0, ("base", "Без изменения", None))
    return dict(start=start, end=end, assets=snapshot["assets"], portfolios=accounts, rates=rates, budget_id=budget_id, warnings=snapshot["warnings"],
                variants=[dict(id=i,name=name,rows=project(start,end,snapshot,t,rates=rates,budget_id=budget_id)) for i,name,t in variants])


@router.post("/projection")
def projection(selection: Selection):
    return results(get_or_create_default_user_id(), selection)


def analyst_command(owner, key, text):
    try:
        terms = Terms.model_validate_json(text)
    except ValidationError as error:
        raise HTTPException(422, "Проверьте вводные сценария: " + "; ".join(
            ".".join(map(str,e["loc"]))+" "+e["msg"] for e in error.errors())) from error
    saved = save(owner, key, terms)
    projection = results(owner, Selection(ids=[key]))
    last = projection["variants"][0]["rows"][-1]
    end = projection["end"].isoformat()
    pay = f" Расчётный платёж {annuity(terms):,.2f} ₽/мес." if terms.financed else ""
    url = "https://wealth.nighttech.ru" + saved["url"]
    return {**saved, "end":end, "capital":last["capital"], "debt":last["debt"], "warnings":projection["warnings"],
            "reply":f"Сценарий «{terms.name}» сохранён до {end}.{pay} {url} " + " ".join(projection["warnings"])}
