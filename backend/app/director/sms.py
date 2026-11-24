"""Owner pairing and write-only device feed. Never accept message text."""
from datetime import date

import hashlib
import secrets
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app.budget_categories_catalog import get_catalog_entry, list_budget_categories
from app.director.history import Direction, Offset, Search, Sort, history_window, order_by, where
from app.db import db_connection
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/director/sms")


def digest(value: str):
    return hashlib.sha256(value.encode()).hexdigest()


class Pair(BaseModel):
    code: str = Field(min_length=20, max_length=100)


class Event(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event_id: UUID
    category: Literal["food", "restaurants", "medicine", "transport", "clothes", "pool", "gym", "tele2", "anticafe", "income-gip", "own-transfer"] | None = None
    bank: Literal["vtb", "tbank"]
    balance_kopecks: int | None = Field(default=None, strict=True, ge=-10**14, le=10**14)
    card_suffix: str | None = Field(default=None, pattern=r"^[0-9]{4}$")
    received_at: AwareDatetime
    kopecks: int = Field(strict=True, ge=-10**14, le=10**14)


@router.get("/status")
def device_status():
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        linked = conn.execute("""SELECT EXISTS (
            SELECT 1 FROM sms_devices WHERE user_id=%s AND token_hash IS NOT NULL
        )""", (owner,)).fetchone()[0]
    return {"linked": linked}


@router.post("/code")
def code():
    user = get_or_create_default_user_id()
    value = secrets.token_urlsafe(18)
    with db_connection() as conn:
        conn.execute("DELETE FROM sms_devices WHERE user_id=%s AND token_hash IS NULL", (user,))
        conn.execute("""INSERT INTO sms_devices(user_id,pairing_hash,expires_at)
            VALUES(%s,%s,now()+interval '10 minutes')""", (user, digest(value)))
    return {"reply": f"Код на 10 минут: {value}"}


@router.post("/pair")
def pair(body: Pair):
    token = secrets.token_urlsafe(32)
    with db_connection() as conn:
        row = conn.execute("""UPDATE sms_devices SET pairing_hash=NULL,token_hash=%s
            WHERE pairing_hash=%s AND expires_at>now() RETURNING id""",
            (digest(token), digest(body.code))).fetchone()
        if not row:
            raise HTTPException(403, "Код истёк или использован")
    return {"token":token}


@router.post("/events")
def receive(body: Event, authorization: str = Header(default="")):
    if (body.balance_kopecks is None) != (body.card_suffix is None):
        raise HTTPException(422, "Остаток требует идентификатора карты")
    if body.category not in (None, "own-transfer") and (body.category == "income-gip") != (body.kopecks > 0):
        raise HTTPException(422, "Распознанная статья расхода требует списания")
    if not body.kopecks:
        raise HTTPException(422, "Нулевая сумма")
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Требуется ключ устройства")
    with db_connection() as conn:
        row = conn.execute("""UPDATE sms_devices SET last_seen=now()
            WHERE token_hash=%s RETURNING user_id""", (digest(authorization[7:]),)).fetchone()
        if not row:
            raise HTTPException(401, "Ключ отозван")
        conn.execute("""INSERT INTO sms_events(user_id,event_id,bank,received_at,kopecks,budget_line_id)
            VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT (user_id,event_id) DO UPDATE
            SET budget_line_id=excluded.budget_line_id WHERE sms_events.budget_line_id IS NULL
            AND excluded.budget_line_id IS NOT NULL AND sms_events.bank=excluded.bank
            AND sms_events.kopecks=excluded.kopecks AND sms_events.received_at=excluded.received_at""",
            (row[0],body.event_id,body.bank,body.received_at,body.kopecks,body.category))
        if body.card_suffix:
            conn.execute("""UPDATE sms_events SET card_suffix=%s,balance_kopecks=%s
                WHERE user_id=%s AND event_id=%s AND bank=%s AND received_at=%s AND kopecks=%s AND card_suffix IS NULL""",
                (body.card_suffix,body.balance_kopecks,row[0],body.event_id,body.bank,body.received_at,body.kopecks))
    return {"ok": True}


@router.post("/revoke")
def revoke():
    with db_connection() as conn:
        conn.execute("DELETE FROM sms_devices WHERE user_id=%s", (get_or_create_default_user_id(),))
    return {"reply":"Все привязки SMS отключены"}


class CategoryChoice(BaseModel):
    line_id: str = Field(min_length=1, max_length=64)


@router.put("/events/{event_id}/category")
def choose_category(event_id: UUID, choice: CategoryChoice):
    entry = get_catalog_entry(choice.line_id)
    if entry is None and choice.line_id != "own-transfer":
        raise HTTPException(422, "Неизвестная статья бюджета")
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        updated = conn.execute("""UPDATE sms_events SET budget_line_id=%s
            WHERE user_id=%s AND event_id=%s AND (%s OR (kopecks > 0)=%s) RETURNING event_id""",
            (choice.line_id, owner, event_id, choice.line_id == "own-transfer", (entry or {}).get("flow") == "income")).fetchone()
        if not updated:
            raise HTTPException(422, "Операция отсутствует или статья не подходит по направлению")
    return {"ok": True}


@router.get("/recent")
def recent(offset: Offset = 0, q: Search = "", bank: Literal["vtb", "tbank", ""] = "",
           category: str = "", direction: Direction = "", since: date | None = None,
           until: date | None = None, sort: Sort = "newest"):
    catalog = list_budget_categories() + [{"id":"own-transfer","title":"Между своими счетами","flow":"transfer"}]
    clauses, values = history_window("received_at", "kopecks", direction, since, until)
    if bank:
        clauses.append("bank=%s")
        values.append(bank)
    if category == "uncategorized":
        clauses.append("budget_line_id IS NULL")
    elif category:
        clauses.append("budget_line_id=%s")
        values.append(category)
    term = q.strip().casefold()
    if term:
        banks = [key for key, label in {"vtb":"втб vtb", "tbank":"т-банк тбанк тинькофф tinkoff tbank"}.items() if term in label]
        lines = [c["id"] for c in catalog if term in c["title"].casefold()]
        clauses.append("""(bank=ANY(%s) OR budget_line_id=ANY(%s) OR (budget_line_id IS NULL AND %s)
            OR strpos((kopecks::numeric / 100)::numeric(20,2)::text,%s)>0)""")
        values.extend([banks, lines, term in "без категории", term.replace(",", ".").replace(" ", "")])
    order = order_by(sort, "received_at", "kopecks", "event_id DESC")
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        batch = conn.execute("""SELECT bank,received_at,kopecks,event_id,budget_line_id FROM sms_events
            WHERE user_id=%s""" + where(clauses) + f" ORDER BY {order} LIMIT 51 OFFSET %s",
            [owner, *values, offset]).fetchall()
    rows = batch[:50]
    return {"reply": "\n".join(f"{t:%d.%m %H:%M %z} · {bank} · {k/100:+.2f} ₽" for bank,t,k,_,_ in rows)
            or "Событий пока нет",
            "items": [{"bank": bank, "received_at": ts, "kopecks": amount, "id": event_id, "line_id": line_id}
                      for bank, ts, amount, event_id, line_id in rows],
            "categories": catalog, "has_more": len(batch) > 50}

@router.get("/budget-fact")
def budget_fact(month: str = Query(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")):
    from datetime import datetime
    try:
        start = datetime.strptime(month, "%Y-%m").date()
    except ValueError:
        raise HTTPException(422, "Некорректный месяц") from None
    with db_connection() as conn:
        rows = conn.execute("""SELECT budget_line_id,kopecks>0 AS incoming,count(*),sum(abs(kopecks))
            FROM sms_events WHERE user_id=%s AND received_at >= (%s::date::timestamp AT TIME ZONE 'Europe/Moscow')
            AND received_at < ((%s::date + interval '1 month') AT TIME ZONE 'Europe/Moscow')
            AND budget_line_id IS DISTINCT FROM 'own-transfer' GROUP BY budget_line_id,incoming ORDER BY incoming DESC,4 DESC""",
            (get_or_create_default_user_id(),start,start)).fetchall()
    return {"month":month,"items":[{"category":line, "name":(get_catalog_entry(line) or {}).get("title","Без категории"),
            "incoming":positive,"count":count,"kopecks":int(amount)} for line,positive,count,amount in rows]}
