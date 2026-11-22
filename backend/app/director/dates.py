from datetime import date, datetime, time
from uuid import UUID

from fastapi import HTTPException
from app.budget_month import date_to_budget_cell
from app.db import db_connection
from app.director.statement import MOSCOW


def move_manual_request(user, request_id: UUID, new_date: date):
    when = datetime.combine(new_date, time(), MOSCOW)
    year, month, name = date_to_budget_cell(when)
    with db_connection() as conn:
        row = conn.execute("""SELECT status FROM public.parsing_requests
            WHERE id=%s AND user_id=%s AND source='director' FOR UPDATE""",
            (request_id, user)).fetchone()
        if not row or row[0] != "pending":
            raise HTTPException(409, "Можно изменить дату только ожидающей ручной заявки")
        conn.execute("""UPDATE public.parsing_request_items SET occurred_at=%s,
            budget_fiscal_year=%s, budget_month_index=%s, budget_month_name=%s WHERE request_id=%s""",
            (when, year, month, name, request_id))
    return {"reply": f"Заявка {request_id} перенесена на {new_date:%d.%m.%Y}"}
