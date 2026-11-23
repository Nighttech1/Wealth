"""Owner pairing and write-only device feed. Never accept message text."""
import hashlib
import secrets
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Header, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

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
    bank: Literal["vtb", "tbank"]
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
    if not body.kopecks:
        raise HTTPException(422, "Нулевая сумма")
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Требуется ключ устройства")
    with db_connection() as conn:
        row = conn.execute("""UPDATE sms_devices SET last_seen=now()
            WHERE token_hash=%s RETURNING user_id""", (digest(authorization[7:]),)).fetchone()
        if not row:
            raise HTTPException(401, "Ключ отозван")
        conn.execute("""INSERT INTO sms_events(user_id,event_id,bank,received_at,kopecks)
            VALUES(%s,%s,%s,%s,%s) ON CONFLICT (user_id,event_id) DO NOTHING""",
            (row[0],body.event_id,body.bank,body.received_at,body.kopecks))
    return {"ok": True}


@router.post("/revoke")
def revoke():
    with db_connection() as conn:
        conn.execute("DELETE FROM sms_devices WHERE user_id=%s", (get_or_create_default_user_id(),))
    return {"reply":"Все привязки SMS отключены"}


@router.get("/recent")
def recent():
    with db_connection() as conn:
        rows = conn.execute("""SELECT bank,received_at,kopecks,event_id FROM sms_events
            WHERE user_id=%s ORDER BY received_at DESC,event_id DESC LIMIT 50""", (get_or_create_default_user_id(),)).fetchall()
    return {"reply": "\n".join(f"{t:%d.%m %H:%M %z} · {bank} · {k/100:+.2f} ₽" for bank,t,k,_ in rows)
            or "Событий пока нет",
            "items": [{"bank": bank, "received_at": ts, "kopecks": amount, "id": event_id}
                      for bank, ts, amount, event_id in rows]}
