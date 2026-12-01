"""Owner pairing and write-only device feed. Never accept message text."""
from datetime import date

import hashlib
import secrets
import unicodedata
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, ValidationInfo, field_validator, model_validator

from app.budget_categories_catalog import BudgetFlow, owner_budget_categories
from app.director import sms_sources as sources
from app.director.budget_category_deletion import delete_categories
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
    bank_label: Literal["Дом и ремонт","Автоуслуги","Автомобили","АЗС","Топливо","Маркетплейсы","Электроника","Цветы","Книги","Развлечения","Красота","Здоровье","Образование","ЖКХ","Связь","Путешествия","Отели","Авиабилеты","Ж/д билеты","Кино","Такси","Спорт"] | None = None
    mcc: str | None = Field(default=None, pattern=r"^[0-9]{4}$")
    balance_kopecks: int | None = Field(default=None, strict=True, ge=-10**14, le=10**14)
    card_suffix: str | None = Field(default=None, pattern=r"^[0-9]{4}$")
    counterparty_kind: sources.Kind | None = None
    counterparty: str | None = Field(default=None, max_length=80)
    received_at: AwareDatetime
    kopecks: int = Field(strict=True, ge=-10**14, le=10**14)

    @field_validator("counterparty")
    @classmethod
    def readable_name(cls, name, info: ValidationInfo):
        return sources.clean_name(name, info.data.get("counterparty_kind")) if name is not None else None

    @model_validator(mode="after")
    def complete_name(self):
        if (self.counterparty_kind is None) != (self.counterparty is None):
            raise ValueError("Для названия требуется тип контрагента")
        return self


@router.get("/status")
def device_status():
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        linked = conn.execute("""SELECT EXISTS (
            SELECT 1 FROM sms_devices WHERE user_id=%s AND token_hash IS NOT NULL
        )""", (owner,)).fetchone()[0]
        updated = conn.execute("""SELECT greatest(
            (SELECT max(updated_at) FROM user_app_state WHERE user_id=%s),
            (SELECT max(synced_at) FROM tinvest_accounts WHERE user_id=%s AND active),
            (SELECT max(last_seen) FROM sms_devices WHERE user_id=%s),
            (SELECT max(received_at) FROM sms_events WHERE user_id=%s)
        )""", (owner, owner, owner, owner)).fetchone()[0]
        latest, today = conn.execute("""SELECT max(received_at), count(*) FILTER (WHERE
            (received_at AT TIME ZONE 'Europe/Moscow')::date = (now() AT TIME ZONE 'Europe/Moscow')::date)
            FROM sms_events WHERE user_id=%s""", (owner,)).fetchone()
    return {"linked": linked, "updated_at": updated, "last_sms_at":latest, "sms_today":today}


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
    if (body.mcc or body.bank_label) and (body.kopecks >= 0 or body.category or (body.mcc and body.bank_label)):
        raise HTTPException(422, "Код MCC ожидается у расхода без распознанной категории")
    if not body.kopecks:
        raise HTTPException(422, "Нулевая сумма")
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Требуется ключ устройства")
    with db_connection() as conn:
        row = conn.execute("""UPDATE sms_devices SET last_seen=now()
            WHERE token_hash=%s RETURNING user_id""", (digest(authorization[7:]),)).fetchone()
        if not row:
            raise HTTPException(401, "Ключ отозван")
        from app.budget_categories_catalog import get_budget_category_title
        owner = row[0]
        sources.lock_classification(conn, owner)
        fallback = body.category
        own = fallback == "own-transfer"
        raw = None
        if not own:
            label = get_budget_category_title(fallback) if fallback else None
            raw = "SMS · " + (label or (f"MCC {body.mcc}" if body.mcc else None) or body.bank_label or ("Прочие поступления" if body.kopecks > 0 else "Прочие списания"))
            if fallback and fallback not in owner_budget_categories(conn, owner):
                fallback = "inc-unmapped" if body.kopecks > 0 else "exp-unmapped"
            conn.execute("""INSERT INTO bank_category_mapping(user_id,bank_key,raw_bank_category,internal_budget_line_id)
                VALUES (%s,%s,%s,%s) ON CONFLICT(user_id,bank_key,raw_bank_category) DO NOTHING""",
                (owner, body.bank, raw, fallback))
        name = None if own else body.counterparty
        kind = body.counterparty_kind if name else None
        saved = conn.execute("""INSERT INTO sms_events AS e
            (user_id,event_id,bank,received_at,kopecks,parser_key,parser_own_transfer,
             counterparty_kind,counterparty,counterparty_key,card_suffix,balance_kopecks)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (user_id,event_id) DO UPDATE SET
                parser_own_transfer=e.parser_own_transfer OR excluded.parser_own_transfer,
                parser_key=CASE WHEN e.parser_own_transfer OR excluded.parser_own_transfer THEN NULL
                    WHEN e.counterparty IS NOT NULL AND excluded.counterparty IS NULL THEN e.parser_key
                    WHEN excluded.parser_key IN ('SMS · Прочие поступления','SMS · Прочие списания')
                        THEN coalesce(e.parser_key,excluded.parser_key) ELSE excluded.parser_key END,
                counterparty=CASE WHEN e.parser_own_transfer OR excluded.parser_own_transfer THEN NULL
                    ELSE coalesce(e.counterparty,excluded.counterparty) END,
                counterparty_kind=CASE WHEN e.parser_own_transfer OR excluded.parser_own_transfer THEN NULL
                    ELSE coalesce(e.counterparty_kind,excluded.counterparty_kind) END,
                counterparty_key=CASE WHEN e.parser_own_transfer OR excluded.parser_own_transfer THEN NULL
                    ELSE coalesce(e.counterparty_key,excluded.counterparty_key) END,
                card_suffix=coalesce(e.card_suffix,excluded.card_suffix),
                balance_kopecks=coalesce(e.balance_kopecks,excluded.balance_kopecks)
            WHERE e.bank=excluded.bank AND e.kopecks=excluded.kopecks AND e.received_at=excluded.received_at
            RETURNING event_id""",
            (owner,body.event_id,body.bank,body.received_at,body.kopecks,raw,own,kind,name,
             name.casefold() if name else None,body.card_suffix,body.balance_kopecks)).fetchone()
        if not saved:
            raise HTTPException(409, "Идентификатор уже принадлежит другой операции")
        conn.execute(f"""UPDATE sms_events e SET budget_line_id={sources.AUTO_LINE}
            WHERE user_id=%s AND event_id=%s AND NOT category_locked""", (owner,body.event_id))
    return {"ok": True}


@router.post("/revoke")
def revoke():
    with db_connection() as conn:
        conn.execute("DELETE FROM sms_devices WHERE user_id=%s", (get_or_create_default_user_id(),))
    return {"reply":"Все привязки SMS отключены"}


class CategoryChoice(BaseModel):
    line_id: sources.Line | None


class CategoryTitle(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=100)

    @field_validator("title")
    @classmethod
    def readable_title(cls, value: str) -> str:
        if any(unicodedata.category(char).startswith("C") for char in value):
            raise ValueError("Название содержит управляющие символы")
        return unicodedata.normalize("NFC", " ".join(value.split()))


class CategoryCreate(CategoryTitle):
    parent_id: str | None = Field(default=None, min_length=1,max_length=100)
    flow: BudgetFlow
    id: str | None = Field(default=None, max_length=64, pattern=r"^[a-z0-9][a-z0-9_-]*$")


def evidenced_categories(conn, owner):
    rows = conn.execute("""
        SELECT DISTINCT budget_line_id FROM sms_events WHERE user_id=%(owner)s
        UNION SELECT line_id FROM sms_counterparty_rules WHERE user_id=%(owner)s
        UNION SELECT line_id FROM owner_budget_categories WHERE user_id=%(owner)s
        UNION SELECT parent_id FROM owner_budget_categories WHERE user_id=%(owner)s
        UNION SELECT target FROM director_period_values WHERE user_id=%(owner)s AND scope='budget'
        UNION SELECT i.mapped_budget_line_id FROM parsing_request_items i
            JOIN parsing_requests r ON r.id=i.request_id AND r.status='approved'
            JOIN transactions t ON t.user_id=r.user_id AND t.external_id=i.external_id
            WHERE r.user_id=%(owner)s AND i.item_status='new'
        """, {"owner":owner})
    return {"inc-unmapped", "exp-unmapped", *(line for line, in rows if line)}


@router.get("/categories")
def categories():
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        catalog = owner_budget_categories(conn, owner)
        return {
            "categories": list(catalog.values()),
            "inactive_default_ids": sorted(catalog.keys() - evidenced_categories(conn, owner)),
            "deleted": dict(conn.execute("SELECT line_id,flow FROM deleted_budget_categories WHERE user_id=%s",(owner,)).fetchall()),
            "updated_ids": [row[0] for row in conn.execute(
                "SELECT line_id FROM public.owner_budget_categories WHERE user_id=%s", (owner,)
            ).fetchall()],
        }


def save_category(line_id: str, title: str, new_flow: BudgetFlow | None, parent_id: str | None = None, *, adopt_template=False):
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        sources.lock_classification(conn, owner)
        # Serialize catalog changes per owner, including collisions with built-in labels.
        conn.execute("SELECT id FROM public.users WHERE id=%s FOR UPDATE", (owner,))
        catalog = owner_budget_categories(conn, owner)
        if new_flow is None:
            if line_id not in catalog:
                raise HTTPException(404, "Статья не найдена")
            flow = catalog[line_id]["flow"]
        else:
            if conn.execute("SELECT 1 FROM deleted_budget_categories WHERE user_id=%s AND line_id=ANY(%s)",
                            (owner, [key for key in (line_id, parent_id) if key])).fetchone():
                raise HTTPException(409, "Категория была удалена. Обнови таблицу.")
            if line_id in catalog:
                raise HTTPException(409, "Такой идентификатор уже используется")
            if line_id in {"income", "expenses", "own-transfer", "uncategorized", "rent", "environment"} or line_id.endswith("-gr") or line_id.startswith("group-"):
                raise HTTPException(422, "Этот идентификатор зарезервирован")
            flow = new_flow
        # A user can explicitly add a previously unused template by its name.
        if adopt_template:
            matching = next((row for row in catalog.values() if row["flow"] == flow
                             and row["title"].casefold() == title.casefold()), None)
            if matching and matching["id"] not in evidenced_categories(conn, owner):
                line_id = matching["id"]
        if any(row["id"] != line_id and row["flow"] == flow and
               row["title"].casefold() == title.casefold() for row in catalog.values()):
            raise HTTPException(409, "Статья с таким названием уже существует")
        conn.execute(
            """INSERT INTO public.owner_budget_categories(user_id,line_id,title,flow,parent_id)
               VALUES (%s,%s,%s,%s,%s) ON CONFLICT (user_id,line_id)
               DO UPDATE SET title=EXCLUDED.title""", (owner, line_id, title, flow, parent_id),
        )
    return {"id": line_id, "title": title, "flow": flow}


@router.post("/categories", status_code=201)
def create_category(body: CategoryCreate):
    return save_category(body.id or f"line-{uuid4().hex}", body.title, body.flow, body.parent_id, adopt_template=body.id is None)


@router.put("/categories/{line_id}")
def rename_category(line_id: str, body: CategoryTitle):
    return save_category(line_id, body.title, None)


class CategoryDeletion(BaseModel):
    flow: BudgetFlow
    descendants: list[Annotated[str, Field(min_length=1, max_length=120)]] = Field(default_factory=list, max_length=2000)


@router.delete("/categories/{line_id}")
def remove_category(line_id: str, body: CategoryDeletion):
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        return delete_categories(conn, owner, line_id, body.flow, body.descendants)


@router.put("/events/{event_id}/category")
def choose_category(event_id: UUID, choice: CategoryChoice):
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        sources.lock_classification(conn, owner)
        sources.assign_event(conn, owner, owner_budget_categories(conn, owner), event_id, choice.line_id)
    return {"ok": True}


@router.get("/sources")
def observed_sources(bank: sources.Bank | None = None, direction: sources.SourceDirection | None = None,
                     q: Search = "", offset: Offset = 0, limit: Annotated[int, Query(ge=1, le=100)] = 50):
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        return sources.list_sources(conn, owner, bank, direction, q, offset, limit)


@router.put("/sources")
def save_sources(body: sources.SourceChanges):
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        sources.lock_classification(conn, owner)
        catalog = owner_budget_categories(conn, owner)
        for change in body.changes:
            if isinstance(change, sources.CounterpartyRule):
                sources.save_rule(conn, owner, catalog, change)
            else:
                sources.assign_event(conn, owner, catalog, change.id, change.line_id)
    return {"saved": len(body.changes)}


@router.get("/recent")
def recent(offset: Offset = 0, q: Search = "", bank: Literal["vtb", "tbank", ""] = "",
           category: str = "", direction: Direction = "", since: date | None = None,
           until: date | None = None, sort: Sort = "newest",
           counterparty: Annotated[str | None, Query(max_length=80)] = None,
           counterparty_kind: sources.Kind | None = None):
    owner = get_or_create_default_user_id()
    clauses, values = history_window("received_at", "kopecks", direction, since, until)
    if bank:
        clauses.append("bank=%s")
        values.append(bank)
    if counterparty is not None:
        clauses.append("counterparty_key=%s")
        values.append(unicodedata.normalize("NFKC", " ".join(counterparty.split())).casefold())
    if counterparty_kind is not None:
        clauses.append("counterparty_kind=%s")
        values.append(counterparty_kind)
    if category == "uncategorized":
        clauses.append("budget_line_id IS NULL")
    elif category in {"inc-unmapped", "exp-unmapped"}:
        clauses.append("(budget_line_id=%s OR (budget_line_id IS NULL AND (kopecks > 0)=%s))")
        values.extend([category, category == "inc-unmapped"])
    elif category:
        clauses.append("budget_line_id=%s")
        values.append(category)
    term = q.strip().casefold()
    order = order_by(sort, "received_at", "kopecks", "event_id DESC")
    with db_connection() as conn:
        catalog = list(owner_budget_categories(conn, owner).values())
        catalog.append({"id":"own-transfer","title":"Между своими счетами","flow":"transfer"})
        if term:
            banks = [key for key, label in {"vtb":"втб vtb", "tbank":"т-банк тбанк тинькофф tinkoff tbank"}.items() if term in label]
            lines = [c["id"] for c in catalog if term in c["title"].casefold()]
            clauses.append("""(bank=ANY(%s) OR budget_line_id=ANY(%s) OR
                (budget_line_id IS NULL AND (%s OR (kopecks > 0 AND %s) OR (kopecks < 0 AND %s)))
                OR strpos(coalesce(counterparty_key,''),%s)>0 OR strpos(card_suffix,%s)>0
                OR strpos((kopecks::numeric / 100)::numeric(20,2)::text,%s)>0)""")
            values.extend([banks, lines, term in "без категории", "inc-unmapped" in lines,
                           "exp-unmapped" in lines, unicodedata.normalize("NFKC", " ".join(term.split())), term, term.replace(",", ".").replace(" ", "")])
        batch = conn.execute("""SELECT bank,received_at,kopecks,event_id,budget_line_id,parser_key,
                    counterparty_kind,counterparty,category_locked,card_suffix FROM sms_events
            WHERE user_id=%s""" + where(clauses) + f" ORDER BY {order} LIMIT 51 OFFSET %s",
            [owner, *values, offset]).fetchall()
    rows = batch[:50]
    return {"reply": "\n".join(f"{t:%d.%m %H:%M %z} · {bank} · {k/100:+.2f} ₽" for bank,t,k,*_ in rows)
            or "Событий пока нет",
            "items": [{"bank": bank, "received_at": ts, "kopecks": amount, "id": event_id, "line_id": line_id, "parser_key": parser_key,
                       "counterparty_kind": kind,"counterparty": name,"category_locked": locked,"card_suffix": suffix}
                      for bank, ts, amount, event_id, line_id, parser_key, kind, name, locked, suffix in rows],
            "categories": catalog, "has_more": len(batch) > 50}

@router.get("/budget-fact")
def budget_fact(month: str = Query(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$"), history: bool = False):
    from datetime import datetime
    try:
        start = datetime.strptime(month, "%Y-%m").date()
    except ValueError:
        raise HTTPException(422, "Некорректный месяц") from None
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        catalog = owner_budget_categories(conn, owner)
        if history:
            grouped = conn.execute("""SELECT to_char(received_at AT TIME ZONE 'Europe/Moscow','YYYY-MM') AS period,
                coalesce(budget_line_id, CASE WHEN kopecks>0 THEN 'inc-unmapped' ELSE 'exp-unmapped' END),
                kopecks>0,count(*),sum(abs(kopecks))
                FROM sms_events WHERE user_id=%s AND budget_line_id IS DISTINCT FROM 'own-transfer'
                GROUP BY 1,2,3 ORDER BY 1,3 DESC,5 DESC""", (owner,)).fetchall()
            months = {}
            for period,line,incoming,count,kopecks in grouped:
                months.setdefault(period,[]).append({"category":line,"incoming":incoming,"count":count,
                    "kopecks":int(kopecks),"name":catalog.get(line,{}).get("title","Без категории")})
            return {"month":month, "items":months.get(month,[]), "months":months}
        rows = conn.execute("""SELECT budget_line_id,kopecks>0 AS incoming,count(*),sum(abs(kopecks))
            FROM sms_events WHERE user_id=%s AND received_at >= (%s::date::timestamp AT TIME ZONE 'Europe/Moscow')
            AND received_at < ((%s::date + interval '1 month') AT TIME ZONE 'Europe/Moscow')
            AND budget_line_id IS DISTINCT FROM 'own-transfer' GROUP BY budget_line_id,incoming ORDER BY incoming DESC,4 DESC""",
            (owner,start,start)).fetchall()
        overrides = conn.execute("""SELECT v.target,v.amount,coalesce(sum(abs(e.kopecks)),0)
            FROM director_period_values v LEFT JOIN sms_events e ON e.user_id=v.user_id
            AND coalesce(e.budget_line_id,CASE WHEN e.kopecks>0 THEN 'inc-unmapped' ELSE 'exp-unmapped' END)=v.target
            AND e.received_at > v.confirmed_at AND e.received_at >= (v.month::timestamp AT TIME ZONE 'Europe/Moscow')
            AND e.received_at < ((v.month+interval '1 month') AT TIME ZONE 'Europe/Moscow')
            WHERE v.user_id=%s AND v.scope='budget' AND v.metric='fact' AND v.month=%s
            GROUP BY v.target,v.amount""", (owner,start)).fetchall()
    items = {}
    for line, positive, count, amount in rows:
        category = line or ("inc-unmapped" if positive else "exp-unmapped")
        item = items.setdefault((line,positive), {"category":line,"name":catalog.get(category,{}).get("title","Без категории"),
            "incoming":positive,"count":0,"kopecks":0})
        item["count"] += count
        item["kopecks"] += int(amount)
    for target, amount, subsequent in overrides:
        category = catalog.get(target)
        if category:
            incoming = category["flow"] == "income"
            if target in {"inc-unmapped", "exp-unmapped"}:
                items.pop((None,incoming),None)
            items[(target,incoming)] = {"category":target,"name":category["title"],"incoming":incoming,
                "count":0,"kopecks":int(amount*100)+int(subsequent),"director":True}
    return {"month":month,"items":list(items.values())}
