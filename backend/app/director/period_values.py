"""Monthly values entered by the owner's director, independent of browser snapshots."""
import json
import re
from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from pydantic import BaseModel, Field

from app.budget_categories_catalog import owner_budget_categories
from app.db import db_connection
from app.director.sms_sources import lock_classification

SCOPES = {"бюджет": "budget", "цель": "goal", "стоимость": "value", "прибыль": "profit"}
METRICS = {"план": "plan", "факт": "fact", "пополнение-план": "contributionPlan",
           "пополнение-факт": "contributionFact"}
USAGE = "План-факт бюджет|цель|стоимость|прибыль ID ГГГГ-ММ план|факт СУММА. Доступные ID: План-факт список"


def targets(conn, owner):
    budget = owner_budget_categories(conn, owner)
    entries = {"budget": {k: v["title"] for k, v in budget.items() if v.get("flow") in ("income", "expense")}}
    row = conn.execute("SELECT state FROM public.user_app_state WHERE user_id=%s", (owner,)).fetchone()
    keys = row[0].get("keys", {}) if row else {}
    def read(key, fallback):
        return json.loads(keys[key]) if key in keys else fallback
    goals = {g["id"]: g["title"] for g in read("finance-goals", [])}
    assets = {}
    def collect(value):
        if isinstance(value, list):
            for item in value:
                collect(item)
        elif isinstance(value, dict):
            if value.get("id") and value.get("name"):
                assets[value["id"]] = value["name"]
            for child in value.values():
                if isinstance(child, (list, dict)):
                    collect(child)
    for key in keys:
        if key in ("finance-portfolio", "finance-market-portfolio") or "purchase-plan" in key:
            collect(read(key, {}))
    for account, name, positions in conn.execute("""SELECT account_id,name,positions FROM tinvest_accounts
            WHERE user_id=%s AND active""", (owner,)):
        for i, position in enumerate(positions or []):
            instrument = position.get("uid") or position.get("figi") or position.get("instrument") or str(i)
            assets[f"broker:{account}/{instrument}"] = f"{name} · {position.get('name') or instrument}"
    for asset in read("finance-asset-details", {}):
        assets.setdefault(asset, asset)
    goals.setdefault("linked-mortgage", "Ипотека")
    goals.setdefault("linked-car", "На машину")
    entries.update(goal=goals, value=assets, profit=assets)
    return entries


def command(owner, event_id, text):
    with db_connection() as conn:
        lock_classification(conn, owner)
        choices = targets(conn, owner)
        if text.casefold() == "список":
            groups = [f"{name}: " + ", ".join(f"{v} [{k}]" for k, v in choices[scope].items())
                      for name, scope in SCOPES.items() if scope != "profit"]
            return {"reply": "\n".join(groups)}
        parts = text.split()
        if len(parts) != 5:
            raise HTTPException(422, USAGE)
        section, target, period, field, amount = parts
        scope = SCOPES.get(section.lower())
        metric = METRICS.get(field.lower())
        if scope not in choices or target not in choices[scope] or not metric:
            raise HTTPException(422, USAGE)
        if metric.startswith("contribution") and scope != "value":
            raise HTTPException(422, "Пополнения доступны только для стоимости актива.")
        if not re.fullmatch(r"20\d{2}-(0[1-9]|1[012])", period) or not re.fullmatch(r"-?\d{1,12}([.,]\d{1,2})?", amount):
            raise HTTPException(422, USAGE)
        value = Decimal(amount.replace(",", "."))
        if value < 0 and scope in ("goal", "budget"):
            raise HTTPException(422, "Укажи неотрицательную сумму.")
        saved = conn.execute("""INSERT INTO director_value_receipts VALUES (%s,%s,%s)
            ON CONFLICT DO NOTHING RETURNING event_id""", (owner,event_id,text)).fetchone()
        if saved:
            conn.execute("""INSERT INTO director_period_values (user_id,scope,target,month,metric,amount) VALUES (%s,%s,%s,%s,%s,%s)
                ON CONFLICT (user_id,scope,target,month,metric) DO UPDATE SET amount=EXCLUDED.amount, cleared=false, confirmed_at=clock_timestamp()""",
                (owner,scope,target,date.fromisoformat(period+"-01"),metric,value))
        elif conn.execute("SELECT command FROM director_value_receipts WHERE user_id=%s AND event_id=%s",
                          (owner,event_id)).fetchone()[0] != text:
            raise HTTPException(409, "Идентификатор команды уже использован.")
        return {"reply": f"{'Сохранено' if saved else 'Уже принято ранее'} · {choices[scope][target]} · {period} · {field} {value} ₽"}


class BudgetPlanEdit(BaseModel):
    target: str = Field(min_length=1, max_length=100)
    month: str = Field(pattern=r"^20\d{2}-(0[1-9]|1[0-2])$")
    amount: Decimal | None = Field(ge=0, max_digits=14, decimal_places=2)
    previous: Decimal | None = Field(ge=0, max_digits=14, decimal_places=2)


def save_budget_plan(owner, edit: BudgetPlanEdit):
    period = date.fromisoformat(edit.month + "-01")
    with db_connection() as conn:
        # Director edits and category deletion take this same transaction lock.
        lock_classification(conn, owner)
        categories = owner_budget_categories(conn, owner)
        if edit.target not in categories:
            if conn.execute("SELECT 1 FROM deleted_budget_categories WHERE user_id=%s AND line_id=%s",
                            (owner, edit.target)).fetchone():
                raise HTTPException(409, "Статья удалена.")
            state = conn.execute("SELECT state FROM user_app_state WHERE user_id=%s", (owner,)).fetchone()
            budget = json.loads(state[0]["keys"].get("finance-budget-store", "{}")) if state else {}
            year = str(period.year - (period.month == 1))
            if not any(r.get("id") == edit.target and r.get("kind") == "line"
                       for r in budget.get("rowsByYear", {}).get(year, [])):
                raise HTTPException(422, "Статья бюджета не найдена.")
        key = (owner, edit.target, period)
        prior = conn.execute("""SELECT amount, cleared FROM director_period_values
            WHERE user_id=%s AND scope='budget' AND target=%s AND month=%s AND metric='plan'""", key).fetchone()
        current = prior[0] if prior and not prior[1] else None
        if current != edit.previous and current != edit.amount:
            raise HTTPException(409, "План в этой ячейке изменился на другом устройстве.")
        conn.execute("""INSERT INTO director_period_values(user_id,scope,target,month,metric,amount,cleared)
            VALUES (%s,'budget',%s,%s,'plan',%s,%s)
            ON CONFLICT (user_id,scope,target,month,metric) DO UPDATE SET amount=excluded.amount,
                cleared=excluded.cleared, confirmed_at=clock_timestamp()""",
            (*key, edit.amount or 0, edit.amount is None))
        return dict(scope="budget", target=edit.target, month=edit.month, metric="plan",
                    amount=float(edit.amount or 0), cleared=edit.amount is None)


def list_values(owner):
    with db_connection() as conn:
        rows = conn.execute("""SELECT scope,target,to_char(month,'YYYY-MM'),metric,amount,cleared
            FROM director_period_values WHERE user_id=%s ORDER BY scope,target,month,metric""", (owner,)).fetchall()
    return {"items": [dict(scope=s,target=t,month=m,metric=f,amount=float(v)) | ({"cleared": True} if cleared else {}) for s,t,m,f,v,cleared in rows]}
