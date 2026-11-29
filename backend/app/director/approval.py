"""Apply one reviewed manual entry to the register and synced budget atomically."""
import hashlib
import json
from datetime import UTC, datetime
from decimal import Decimal

from fastapi import HTTPException
from app.director.statement import MOSCOW
from app.db import db_connection
from app.director.sms_sources import lock_classification
from app.parsing_requests import approve_request, get_request_detail


def preview(user, rid):
    with db_connection() as conn:
        detail = get_request_detail(conn, user, rid)
    if not detail or detail.source != "director" or detail.status != "pending" or len(detail.items) != 1:
        raise HTTPException(409, "Для просмотра нужна открытая ручная заявка")
    item = detail.items[0]
    code = revision(detail)
    return {"reply": f"{detail.title} · {item.occurred_at.astimezone(MOSCOW):%d.%m.%Y %H:%M МСК} · {item.amount} {item.currency}"
                     f" · {item.mapped_category}\nЧтобы провести: Подтвердить {rid} {code}"}


def revision(detail):
    return hashlib.sha256(detail.model_dump_json().encode()).hexdigest()[:12]


def update_budget(store, change):
    rows = store["rowsByYear"][str(change.fiscal_year)]
    matches = [i for i, row in enumerate(rows) if row["id"] == change.budget_line_id and row["kind"] == "line"]
    if len(matches) != 1:
        raise ValueError("Missing or ambiguous budget line")
    index = matches[0]
    month = change.month_index
    amounts = rows[index]["months"]
    amounts[month] = float(Decimal(str(amounts[month] or 0)) + Decimal(str(change.delta)))
    # Update only group/section totals containing the modified line. Mirrors budgetRollups.ts.
    for i, parent in enumerate(rows[:index]):
        kind = parent["kind"]
        if kind not in {"group", "section"}:
            continue
        boundaries = {"section"} if kind == "section" else {"group", "section"}
        end = next((j for j in range(i + 1, len(rows)) if rows[j]["kind"] in boundaries
                    and rows[j]["indent"] <= parent["indent"]), len(rows))
        if index < end:
            total = sum(Decimal(str(row["months"][month] or 0)) for row in rows[i+1:end] if row["kind"] == "line")
            parent["months"][month] = float(total)


def confirm(user, rid, code):
    with db_connection() as conn:
        lock_classification(conn, user)
        conn.execute("SELECT id FROM public.parsing_requests WHERE user_id=%s AND id=%s FOR UPDATE", (user, rid))
        detail = get_request_detail(conn, user, rid)
        if not detail or detail.source != "director" or len(detail.items) != 1:
            raise HTTPException(409, "Для проведения нужна ручная заявка")
        if detail.status == "approved":
            return {"reply": f"Заявка {rid} уже проведена"}
        if detail.status != "pending" or revision(detail) != code:
            raise HTTPException(409, "Заявка изменилась. Запросите новый просмотр.")
        _, changes = approve_request(conn, user, rid)
        if changes:
            row = conn.execute("SELECT state FROM public.user_app_state WHERE user_id=%s FOR UPDATE", (user,)).fetchone()
            try:
                state = row[0]
                store = json.loads(state["keys"]["finance-budget-store"])
                for change in changes:
                    update_budget(store, change)
            except (IndexError, TypeError, KeyError, ValueError, ArithmeticError):
                raise HTTPException(409, "Сначала синхронизируйте бюджет с сайта или подтвердите заявку в «Парсинге».")
            state["keys"]["finance-budget-store"] = json.dumps(store, ensure_ascii=False)
            state["updated_at"] = datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            conn.execute("UPDATE public.user_app_state SET state=%s::jsonb, updated_at=now() WHERE user_id=%s",
                         (json.dumps(state), user))
    return {"reply": f"Заявка {rid} проведена. Откройте актуальный бюджет с сервера."}
