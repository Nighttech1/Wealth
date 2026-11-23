"""Shared filters for the owner's two money movement lists."""
from typing import Annotated, Literal

from fastapi import HTTPException, Query

Sort = Literal["newest", "oldest", "amount_desc", "amount_asc"]
Direction = Literal["in", "out", ""]
Search = Annotated[str, Query(max_length=160)]
Offset = Annotated[int, Query(ge=0)]


def history_window(stamp, amount, direction, since, until):
    if since and until and since > until:
        raise HTTPException(422, "Начало периода позже окончания.")
    clauses, values = [], []
    if since:
        clauses.append(f"{stamp} >= (%s::date::timestamp AT TIME ZONE 'Europe/Moscow')")
        values.append(since)
    if until:
        clauses.append(f"{stamp} < ((%s::date + 1)::timestamp AT TIME ZONE 'Europe/Moscow')")
        values.append(until)
    if direction:
        clauses.append(f"{amount} > 0" if direction == "in" else f"{amount} < 0")
    return clauses, values


def order_by(sort, stamp, amount, tie, currency=None):
    if sort in ("amount_desc", "amount_asc"):
        group = f"{currency} ASC NULLS LAST, " if currency else ""
        sign = "DESC" if sort == "amount_desc" else "ASC"
        return f"{group}{amount} {sign} NULLS LAST, {stamp} DESC, {tie}"
    return f"{stamp} {'ASC' if sort == 'oldest' else 'DESC'}, {tie}"


def where(extra):
    return "".join(" AND " + clause for clause in extra)
