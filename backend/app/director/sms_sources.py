"""Classification of structured, device-observed SMS counterparties."""
import re
import unicodedata
from typing import Annotated, Literal
from uuid import UUID

from fastapi import HTTPException
from psycopg.rows import dict_row
from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator

Bank = Literal["vtb", "tbank"]
SourceDirection = Literal["incoming", "outgoing"]
Kind = Literal["merchant", "person", "organization"]
Line = Annotated[str, Field(min_length=1, max_length=64)]

# Accept a short display name, never a message, a URL, or payment credentials.
PRIVATE_TEXT = re.compile(
    r"(?:[*хx]{2,}|\*)\s*\d{2,}|\b(?:https?|www|sms|otp|pin|cvv|cvc|code|password|iban|инн|бик|снилс|паспорт|"
    r"код|пароль|баланс|остаток|доступно|зачислен[а-яё]*|списан[а-яё]*|пополн[а-яё]*|"
    r"перевод|покупка|оплата|карта|карты|счёт|счет|телефон|руб(?:ль|ля|лей)?|"
    r"rub|usd|eur|balance|payment|purchase|credited|debited|transfer|card)\b|"
    r"\d\s*[рp]\b", re.IGNORECASE)
HOST = re.compile(r"(?:[a-zа-яё0-9-]+\.)+(?:ru|com|net|org|рф|io|su)\b", re.IGNORECASE)
NAME_PUNCTUATION = " _.,'’&()«»\"-–—*"


def clean_name(name: str, kind: Kind | None) -> str:
    if any(unicodedata.category(char).startswith("C") for char in name):
        raise ValueError("Ожидается краткое название контрагента")
    name = " ".join(unicodedata.normalize("NFKC", name).split())
    if (not 2 <= len(name) <= 80 or len(name.split()) > 10
            or not any(c.isalpha() for c in name) or sum(c.isdigit() for c in name) > 4
            or any(not (c.isalpha() or c.isdecimal() or c in NAME_PUNCTUATION) for c in name)
            or PRIVATE_TEXT.search(name) or (kind != "merchant" and re.search(r"\d{4}", name))
            or (HOST.search(name) and not (kind == "merchant" and HOST.fullmatch(name)))):
        raise ValueError("Ожидается краткое название контрагента")
    return name


class CounterpartyRule(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["counterparty"]
    bank: Bank
    direction: SourceDirection
    counterparty_kind: Kind
    counterparty: str = Field(max_length=80)
    line_id: Line | None

    @field_validator("counterparty")
    @classmethod
    def safe_name(cls, name: str, info: ValidationInfo):
        return clean_name(name, info.data.get("counterparty_kind"))


class OperationChoice(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["operation"]
    id: UUID
    line_id: Line | None


class SourceChanges(BaseModel):
    model_config = ConfigDict(extra="forbid")
    changes: list[Annotated[CounterpartyRule | OperationChoice, Field(discriminator="type")]] = Field(min_length=1, max_length=500)


def lock_classification(conn, owner):
    # Serialize reading the rule and recording an event with historical reassignment.
    conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 824561))", (str(owner),))


MATCH_RULE = """r.user_id=e.user_id AND r.bank=e.bank
    AND r.direction=CASE WHEN e.kopecks>0 THEN 'incoming' ELSE 'outgoing' END
    AND r.counterparty_kind=e.counterparty_kind AND r.counterparty_key=e.counterparty_key"""

AUTO_LINE = f"""CASE WHEN e.parser_own_transfer THEN 'own-transfer' ELSE coalesce(
    (SELECT r.line_id FROM sms_counterparty_rules r WHERE {MATCH_RULE}),
    (SELECT m.internal_budget_line_id FROM bank_category_mapping m WHERE
     m.user_id=e.user_id AND m.bank_key=e.bank AND m.raw_bank_category=e.parser_key)) END"""


def validate_line(catalog, line_id, incoming):
    if line_id is None or line_id == "own-transfer":
        return
    flow = "income" if incoming else "expense"
    if catalog.get(line_id, {}).get("flow") != flow:
        raise HTTPException(422, "Статья отсутствует или не подходит по направлению")


def assign_event(conn, owner, catalog, event_id, line_id):
    row = conn.execute("SELECT kopecks>0 FROM sms_events WHERE user_id=%s AND event_id=%s",
                       (owner, event_id)).fetchone()
    if row is None:
        raise HTTPException(422, "Операция отсутствует")
    validate_line(catalog, line_id, row[0])
    conn.execute(f"""UPDATE sms_events e SET category_locked=%s,
                    budget_line_id=coalesce(%s,{AUTO_LINE})
                    WHERE user_id=%s AND event_id=%s""", (line_id is not None, line_id, owner, event_id))


def save_rule(conn, owner, catalog, rule):
    incoming = rule.direction == "incoming"
    validate_line(catalog, rule.line_id, incoming)
    group = (owner, rule.bank, rule.counterparty_kind, rule.counterparty.casefold(), incoming)
    scope = """e.user_id=%s AND e.bank=%s AND e.counterparty_kind=%s
               AND e.counterparty_key=%s AND (e.kopecks>0)=%s AND NOT e.parser_own_transfer"""
    if not conn.execute(f"SELECT 1 FROM sms_events e WHERE {scope} LIMIT 1", group).fetchone():
        raise HTTPException(422, "Источник отсутствует в операциях")
    identity = (*group[:4], rule.direction)
    if rule.line_id is None:
        conn.execute("""DELETE FROM sms_counterparty_rules WHERE user_id=%s AND bank=%s
                     AND counterparty_kind=%s AND counterparty_key=%s AND direction=%s""", identity)
    else:
        conn.execute("""INSERT INTO sms_counterparty_rules(user_id,bank,counterparty_kind,counterparty_key,direction,line_id)
                     VALUES(%s,%s,%s,%s,%s,%s)
                     ON CONFLICT (user_id,bank,direction,counterparty_kind,counterparty_key)
                     DO UPDATE SET line_id=excluded.line_id""", (*identity, rule.line_id))
    conn.execute(f"UPDATE sms_events e SET budget_line_id={AUTO_LINE} WHERE {scope} AND NOT category_locked", group)


def list_sources(conn, owner, bank, direction, q, offset, limit):
    clauses = ["user_id=%s"]
    values = [owner]
    if bank:
        clauses.append("bank=%s")
        values.append(bank)
    if direction:
        clauses.append("(kopecks>0)=%s")
        values.append(direction == "incoming")
    search_column = ""
    search_filter = ""
    term = unicodedata.normalize("NFKC", " ".join(q.split())).casefold()
    if term:
        search_column = """, bool_or(strpos(coalesce(counterparty_key,''),%s)>0 OR strpos(card_suffix,%s)>0
                    OR strpos((kopecks::numeric / 100)::numeric(20,2)::text,%s)>0
                    OR strpos(lower(coalesce(parser_key,'')),%s)>0) OVER w AS matched"""
        search_filter = "AND e.matched"
        values.extend((term, term, term.replace(",", ".").replace(" ", ""), term))
    # A nameless message forms its own group. Representative fields all come from
    # the same latest event, including when several operations share a timestamp.
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(f"""WITH filtered AS (
            SELECT * FROM sms_events WHERE {" AND ".join(clauses)}
        ), ranked AS (
            SELECT *, row_number() OVER w AS rn, count(*) OVER w AS count {search_column}
            FROM filtered WINDOW w AS (PARTITION BY bank,(kopecks>0),counterparty_kind,counterparty_key,
                         CASE WHEN counterparty_key IS NULL THEN event_id END
                         ORDER BY received_at DESC,event_id DESC
                         ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING))
            SELECT CASE WHEN e.counterparty_key IS NULL THEN 'operation' ELSE 'counterparty' END AS type,
                e.bank, CASE WHEN e.kopecks>0 THEN 'incoming' ELSE 'outgoing' END AS direction,
                e.counterparty_kind,e.counterparty,e.count,e.received_at,e.kopecks,e.card_suffix,
                CASE WHEN e.counterparty_key IS NULL THEN e.event_id END AS id,
                CASE WHEN e.counterparty_key IS NULL THEN e.budget_line_id ELSE r.line_id END AS line_id,
                e.category_locked,e.parser_key
            FROM ranked e LEFT JOIN sms_counterparty_rules r ON {MATCH_RULE}
            WHERE rn=1 {search_filter} ORDER BY e.received_at DESC,e.event_id DESC LIMIT %s OFFSET %s""",
                    (*values,limit+1,offset))
        rows = cur.fetchall()
    return {"items": rows[:limit], "has_more": len(rows)>limit}
