"""Reporting currency and daily Bank of Russia reference rates (RUB per unit)."""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from urllib.request import urlopen
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from psycopg.types.json import Jsonb

from app.db import db_connection

SOURCE = "https://www.cbr.ru/scripts/XML_daily.asp"


def parse_rates(payload):
    root = ET.fromstring(payload)
    effective = datetime.strptime(root.attrib["Date"], "%d.%m.%Y").date()
    rates = {"RUB": 1.0}
    for entry in root.findall("Valute"):
        code = entry.findtext("CharCode")
        nominal = Decimal(entry.findtext("Nominal", "0"))
        value = Decimal(entry.findtext("Value", "0").replace(",", "."))
        if code and nominal > 0 and value.is_finite() and value > 0:
            rates[code] = float(value / nominal)
    if "USD" not in rates or "EUR" not in rates:
        raise ValueError("Incomplete exchange-rate table")
    return effective, rates


def get_rates(owner, *, refresh=False):
    now = datetime.now(timezone.utc)
    with db_connection() as conn:
        pref = conn.execute("SELECT currency FROM wealth_valuation_preferences WHERE user_id=%s", (owner,)).fetchone()
        cached = conn.execute("SELECT effective_date,rates,checked_at FROM wealth_exchange_rates").fetchone()
    stale = not cached or now - cached[2] >= timedelta(hours=1)
    if refresh:
        try:
            day = now.astimezone(ZoneInfo("Europe/Moscow")).strftime("%d/%m/%Y")
            with urlopen(SOURCE + "?date_req=" + day, timeout=5) as response:
                effective, rates = parse_rates(response.read(524288))
            with db_connection() as conn:
                conn.execute("""INSERT INTO wealth_exchange_rates VALUES(true,%s,%s,%s)
                    ON CONFLICT(singleton) DO UPDATE SET effective_date=excluded.effective_date,
                    rates=excluded.rates,checked_at=excluded.checked_at
                    WHERE excluded.effective_date>=wealth_exchange_rates.effective_date""", (effective, Jsonb(rates), now))
                cached = conn.execute("SELECT effective_date,rates,checked_at FROM wealth_exchange_rates").fetchone()
                stale = now - cached[2] >= timedelta(hours=1)
        except (OSError, ValueError, KeyError, InvalidOperation, ET.ParseError):
            stale = True
    return {"currency": pref[0] if pref else "RUB", "rates": cached[1] if cached else {"RUB": 1},
            "date": cached[0] if cached else None, "stale": stale}


def set_currency(owner, currency):
    with db_connection() as conn:
        row = conn.execute("SELECT rates FROM wealth_exchange_rates").fetchone()
        if currency != "RUB" and (not row or currency not in row[0]):
            raise HTTPException(422, "Для валюты нет курса ЦБ")
        conn.execute("""INSERT INTO wealth_valuation_preferences VALUES (%s,%s)
                    ON CONFLICT(user_id) DO UPDATE SET currency=excluded.currency""", (owner, currency))
    return {"currency": currency}
