from csv import Error as csv_error
import json
import os
import re
from datetime import date, datetime, time
from decimal import Decimal
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

from app.config import settings
from app.db import db_connection
from app.director.approval import confirm, preview
from app.director.sms import recent as recent_sms
from app.director.tinvest import balances
from app.services.user_app_state_service import get_user_app_state
from app.forecast.router import analyst_command
from app.director import period_values, trade_plan
from app.director.dates import move_manual_request
from app.director.statement import MOSCOW, parse_statement
from app.models import TransactionModel
from app.parsing_requests import create_request_from_transactions, list_requests, reject_request
from app.services.bank_parser_settings import get_bank_parser_enabled
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/director", tags=["director"])
HELP = (trade_plan.USAGE + " Сводка · Сверка активов · Свободные рубли · Обновить свободные рубли · СМС (предварительные операции) · Заявки · Расход 350 кофе · Доход 5000 аванс. "
        "Перенос UUID ГГГГ-ММ-ДД меняет дату ручной заявки. Можно указать дату: Расход 350 2026-11-22 кофе. Отмена UUID отменяет ожидающую заявку. "
        "Просмотр UUID показывает ручную заявку и команду подтверждения. Банковские заявки подтверждаются в «Парсинге».")
POLICY = ("Ты финансовый директор владельца Wealth. Отвечай по-русски. У тебя только сводка "
          "учтённых операций текущего месяца, отдельно по валютам. Она может быть неполной. "
          "Отличай оборот, остаток, капитал и денежный поток. Переводы между своими счетами "
          "и возвраты надо сверять. Сравнивай сценарии при одинаковых горизонтах, учитывай "
          "комиссии, ликвидность и явные допущения. Для недостающих данных задай вопрос. "
          "У тебя нет доступа к платежам. Не заявляй о записи данных. Для записи подскажи: " + HELP)


METHODS = Path(__file__).with_name("methods.md").read_text()


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=3500)


class Message(BaseModel):
    history: list[Turn] = Field(default_factory=list, max_length=8)
    text: str = Field(min_length=1, max_length=3500)
    event_id: UUID = Field(default_factory=uuid4)


def summary():
    with db_connection() as conn:
        rows = conn.execute("""
            SELECT currency, count(*), sum(greatest(amount,0)), -sum(least(amount,0))
            FROM public.transactions WHERE user_id=%s
              AND date_trunc('month', occurred_at AT TIME ZONE 'Europe/Moscow')
                = date_trunc('month', now() AT TIME ZONE 'Europe/Moscow') GROUP BY currency ORDER BY currency
        """, (get_or_create_default_user_id(),)).fetchall()
    lines = [f"{cur}: {n} операций, поступило {inc:,.2f}, списано {out:,.2f}"
             for cur, n, inc, out in rows]
    return "Учтённые операции за текущий месяц (Москва). " + ("\n".join(lines) or "Записей пока нет.")


def reconcile_assets():
    sources = [s for s in balances()["items"] if s["asset_id"] != "@skip"]
    lines = ["Остатки подключённых счетов"]
    for source in sources:
        lines.append(f"{source['name']} · {source['amount']:,.2f} ₽ · {source['observed_at']:%d.%m.%Y %H:%M %Z}")
    total = sum((s["amount"] for s in sources), Decimal(0))
    lines.append(f"Итого по счетам {total:,.2f} ₽")
    state = get_user_app_state(get_or_create_default_user_id())
    raw = (state or {}).get("keys", {}).get("finance-portfolio")
    if raw:
        try:
            categories = json.loads(raw)["categories"]
            saved = [f"{c['title']} · {Decimal(str(c['totalRub'])):,.2f} ₽" for c in categories]
        except (ValueError, KeyError, TypeError, ArithmeticError):
            saved = []
        if saved:
            lines.extend(["Сохранённые оценки портфелей до сверки", *saved])
    return "\n".join(lines)


def payout_statement(ticker):
    lines = []
    for account in balances()["items"]:
        positions = [p for p in account.get("positions") or [] if (p.get("ticker") or "").upper() == ticker]
        keys = {p[k] for p in positions for k in ("uid","figi") if p.get(k)}
        totals = {}
        entries = []
        for row in account.get("payouts") or []:
            matches = row["instrument_key"] in keys if row["instrument_key"] else len(positions)==1 and row["ticker"].upper()==ticker
            if matches and row["amount"] is not None and row["currency"]:
                code = row["currency"].upper()
                totals[code] = totals.get(code, Decimal(0)) + row["amount"]
                entries.append(f"{row['day']} · {row['kind'].removeprefix('OPERATION_TYPE_')} · {row['amount']:,.2f} {code}")
        if positions:
            lines.extend([account["name"], *entries, "Итого по найденным операциям " +
                         (" + ".join(f"{n:,.2f} {c}" for c,n in totals.items()) or "0")])
            if not account.get("income_since"):
                lines.append("Загрузка истории не подтверждена")
    return "\n".join(lines) or "Открытая позиция с таким тикером не найдена."


@router.get("", response_class=HTMLResponse)
def page(request: Request):
    from .sessions import COOKIE, valid
    html = Path(__file__).with_name("page.html").read_text()
    if valid(request.cookies.get(COOKIE, ""), "director"):
        # Work only has access to the message route. Polling SMS status here
        # would challenge an already signed-in director for owner credentials.
        return html.replace('data-work="false"', 'data-work="true"')
    return html


@router.post("/statement")
async def statement(request: Request):
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > 2_000_000:
            raise HTTPException(413, "Файл больше 2 МБ")
    try:
        tx, items, skipped = parse_statement(bytes(data))
    except (ValueError, UnicodeError, csv_error, AttributeError, TypeError) as exc:
        raise HTTPException(422, str(exc)) from exc
    user = get_or_create_default_user_id()
    with db_connection() as conn:
        if not get_bank_parser_enabled(conn, user):
            raise HTTPException(403, "Включите банковский парсер в Wealth")
        rid = create_request_from_transactions(conn, user, source="tbank", bank_key="tbank",
                    title="Т-Банк · история операций", raw_lake_id=None, transactions=tx, raw_items=items)
    return {"reply": f"Заявка {rid}. На сверку: {len(tx)}, пропущено по статусу: {skipped}. Откройте «Парсинг»."}


@router.get("/trade-plan/{month}")
def monthly_trade_plan(month: str):
    if not re.fullmatch(r"20\d{2}-(0[1-9]|1[012])", month):
        raise HTTPException(422, trade_plan.USAGE)
    return trade_plan.command(get_or_create_default_user_id(), None, month)


@router.get("/period-values")
def period_records():
    return period_values.list_values(get_or_create_default_user_id())


@router.put("/budget-plan")
def edit_budget_plan(body: period_values.BudgetPlanEdit):
    return period_values.save_budget_plan(get_or_create_default_user_id(), body)


@router.post("/message")
def message(body: Message):
    text = body.text.strip()
    cmd = text.casefold()
    if cmd in {"/start", "/help", "помощь"}:
        return {"reply": HELP}
    if re.fullmatch(r"свободные\s+рубли[?.!]?", cmd):
        from .cash_report import cash_report
        _, snapshot = balances(with_revision=True)
        return cash_report(snapshot["items"])
    if re.fullmatch(r"обновить\s+свободные\s+рубли[.!]?", cmd):
        from .cash_snapshot import request_refresh
        return request_refresh(get_or_create_default_user_id())
    if cmd in {"смс", "sms"}:
        return recent_sms()
    if cmd.startswith("сверка смс "):
        try:
            day, hour = cmd.split()[2:]
            start = datetime.combine(date.fromisoformat(day), time(int(hour)), MOSCOW)
        except (TypeError, ValueError):
            raise HTTPException(422, "Сверка СМС ГГГГ-ММ-ДД ЧЧ") from None
        with db_connection() as conn:
            rows = conn.execute("""SELECT bank,count(*) FROM sms_events WHERE user_id=%s AND kopecks<0
                AND received_at >= %s AND received_at < %s + interval '1 hour' GROUP BY bank""",
                (get_or_create_default_user_id(),start,start)).fetchall()
        return {"reply": f"{start:%d.%m.%Y %H}:00–{start:%H}:59 МСК · входящие SMS о списаниях: "
                + (", ".join(f"{bank}: {count}" for bank,count in rows) or "0")}
    if re.fullmatch(r"выплаты [a-zа-я0-9._-]{1,24}", cmd):
        return {"reply": payout_statement(cmd.split()[1].upper())}
    if re.fullmatch(r"сверка облигаций(?: [a-z0-9]{12}){1,4}", cmd):
        from .investment_evidence import bond_period_evidence
        return {"reply": "Котировки и операции по указанным выпускам.", "positions":
                bond_period_evidence(balances()["items"], set(cmd.upper().split()[2:]))}
    if cmd == "сверка доходности":
        from .investment_evidence import report
        return {"reply": "Данные последнего брокерского снимка для проверки годовой доходности.",
                "positions": report(balances()["items"], valuation_settings()["rates"])}
    if cmd == "сверка активов":
        return {"reply": reconcile_assets()}
    if cmd in {"/summary", "сводка"}:
        return {"reply": summary()}
    user = get_or_create_default_user_id()
    if cmd=="финплан" or cmd.startswith("финплан "):
        return trade_plan.command(user, body.event_id, text[len("финплан"):].strip())
    if cmd.startswith("план-факт "):
        return period_values.command(user, body.event_id, text.split(maxsplit=1)[1])
    if cmd.startswith("прогноз "):
        return analyst_command(user, body.event_id, text.split(maxsplit=1)[1])
    if cmd == "заявки":
        with db_connection() as conn:
            rows = list_requests(conn, user)
        return {"reply": "\n".join(f"{r.id} · {r.title} · {r.status}" for r in rows[:12]) or "Заявок нет"}
    if cmd.startswith(("просмотр ", "подтвердить ")):
        parts = cmd.split()
        try:
            rid = UUID(parts[1])
            if parts[0] == "просмотр" and len(parts) == 2:
                return preview(user, rid)
            if parts[0] == "подтвердить" and len(parts) == 3:
                return confirm(user, rid, parts[2])
        except ValueError:
            pass
        raise HTTPException(422, "Запросите «Просмотр UUID», затем используйте команду из ответа.")
    if cmd.startswith("перенос "):
        try:
            _, rid, day = text.split()
            return move_manual_request(user, UUID(rid), date.fromisoformat(day))
        except ValueError:
            raise HTTPException(422, "Формат: Перенос UUID ГГГГ-ММ-ДД")
    if cmd.startswith("отмена "):
        try:
            rid = UUID(text.split(maxsplit=1)[1])
        except ValueError:
            raise HTTPException(422, "Укажите UUID из списка заявок")
        with db_connection() as conn:
            result = reject_request(conn, user, rid)
        return {"reply": "Заявка отменена" if result else "Ожидающая заявка не найдена"}
    match = re.fullmatch(r"(расход|доход)\s+(\d{1,12}(?:[.,]\d{1,2})?)\s+(?:(\d{4}-\d{2}-\d{2})\s+)?(.{1,120})", text, re.I)
    if match:
        kind, value, day, description = match.groups()
        try:
            when = datetime.combine(date.fromisoformat(day), time(), MOSCOW) if day else datetime.now(MOSCOW)
        except ValueError:
            raise HTTPException(422, "Некорректная дата")
        amount = Decimal(value.replace(",", ".")) * (-1 if kind.casefold() == "расход" else 1)
        if amount == 0:
            raise HTTPException(422, "Сумма должна быть больше нуля")
        external = f"director-{body.event_id}"
        with db_connection() as conn:
            conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))", (external,))
            row = conn.execute("""SELECT i.request_id FROM public.parsing_request_items i JOIN
                public.parsing_requests r ON r.id=i.request_id WHERE r.user_id=%s AND i.external_id=%s""",
                (user, external)).fetchone()
            if row:
                return {"reply": f"Эта заявка уже сохранена: {row[0]}"}
            tx = TransactionModel(external_id=external, amount=amount, occurred_at=when, currency="RUB")
            rid = create_request_from_transactions(conn, user, source="director", bank_key="director",
                    title=f"{kind} · {description}", raw_lake_id=None, transactions=[tx],
                    raw_items=[{"id": external, "description": description}])
        return {"reply": f"Заявка {rid}: {when:%d.%m.%Y}, {amount} ₽, {description}. Для подтверждения отправьте «Просмотр {rid}»."}
    if not settings.openai_api_key:
        return {"reply": "Для свободного диалога нужен ключ модели. " + HELP}
    try:
        response = httpx.post(settings.openai_api_base_url.rstrip("/") + "/chat/completions",
            headers={"Authorization": "Bearer " + settings.openai_api_key},
            json={"model": os.getenv("WEALTH_DIRECTOR_MODEL", "gpt-4o-mini"),
                  "messages": [{"role":"system","content": POLICY + "\n" + METHODS + "\n" + summary()},
                               *[turn.model_dump() for turn in body.history],
                               {"role":"user","content": text}]}, timeout=45)
        response.raise_for_status()
        return {"reply": response.json()["choices"][0]["message"]["content"]}
    except (httpx.HTTPError, ValueError, KeyError, IndexError):
        raise HTTPException(502, "Модель временно недоступна. Команды учёта доступны.")


@router.get("/valuation")
def valuation_settings():
    from .valuation import get_rates
    return get_rates(get_or_create_default_user_id())


@router.put("/valuation/{currency}")
def update_valuation(currency: str):
    from .valuation import set_currency
    return set_currency(get_or_create_default_user_id(), currency)
