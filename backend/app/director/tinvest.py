"""Owner-only read access to the broker. No trade methods or customizable upstream URLs."""
import hashlib
import hmac
import os
import ssl
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo
from uuid import uuid4

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, SecretStr, Field
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from app.director import balance_snapshot, cash_snapshot
from app.director.free_rubles import build_cash, position_cash
from app.director.broker_evidence import attach_quote_dates, execution_details
from app.director.currency_basis import HistoricalRates, enrich_cash
from app.director.history import Direction, Offset, Search, Sort, history_window, order_by, where
from app.db import db_connection
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/director/tinvest")
BASE = "https://invest-public-api.tbank.ru/rest/tinkoff.public.invest.api.contract.v1."
READ_ONLY = "ACCOUNT_ACCESS_LEVEL_READ_ONLY"


class BrokerError(Exception):
    pass


class Credentials(BaseModel):
    token: SecretStr


def encryption_key():
    secret = os.environ.get("JWT_SECRET", "")
    if len(secret) < 32:
        raise RuntimeError("Investment credential storage unavailable")
    return hmac.new(secret.encode(), b"wealth:tinvest:token:v1", hashlib.sha256).hexdigest()


def client(token):
    trust = ssl.create_default_context()
    trust.load_verify_locations(cafile=str(Path(__file__).with_name("tbank-root.pem")))
    return httpx.Client(headers={"Authorization": "Bearer " + token}, verify=trust,
                        follow_redirects=False, trust_env=False, timeout=20)


def call(api, method, payload):
    try:
        r = api.post(BASE + method, json=payload)
        if r.status_code in (401, 403):
            raise BrokerError("Банк отклонил доступ. Проверь токен и выбранные счета.")
        if r.status_code == 429:
            raise BrokerError("Банк временно ограничил частоту запросов.")
        r.raise_for_status()
        return r.json()
    except (httpx.HTTPError, ValueError):
        raise BrokerError("Т-Инвестиции временно недоступны.") from None


def accounts(api):
    rows = call(api, "UsersService/GetAccounts", {"status": "ACCOUNT_STATUS_OPEN"})["accounts"]
    if any(row.get("accessLevel") == "ACCOUNT_ACCESS_LEVEL_FULL_ACCESS" for row in rows):
        raise BrokerError("Выпусти токен с уровнем «Только для чтения».")
    return [row for row in rows if row.get("accessLevel") == READ_ONLY]


def money(value):
    return Decimal(value.get("units", 0)) + Decimal(value.get("nano", 0)) / Decimal(10**9)


def asset_classes(portfolio):
    fields = {
        "shares": "totalAmountShares", "bonds": "totalAmountBonds", "funds": "totalAmountEtf",
        "currency": "totalAmountCurrencies", "futures": "totalAmountFutures",
        "options": "totalAmountOptions", "structured": "totalAmountSp",
    }
    result = {}
    for key, field in fields.items():
        value = portfolio.get(field)
        if value and value.get("currency", "").lower() == "rub":
            result[key] = str(money(value))
    return result


PAYOUT_TYPES = ("OPERATION_TYPE_COUPON", "OPERATION_TYPE_DIVIDEND",
                "OPERATION_TYPE_DIV_EXT", "OPERATION_TYPE_OVERNIGHT", "OPERATION_TYPE_OVER_INCOME",
                "OPERATION_TYPE_DIVIDEND_TAX", "OPERATION_TYPE_BOND_TAX",
                "OPERATION_TYPE_DIVIDEND_TAX_PROGRESSIVE", "OPERATION_TYPE_BOND_TAX_PROGRESSIVE",
                "OPERATION_TYPE_TAX_CORRECTION_COUPON")


# Executed cash income and charges only. Security trades, redemptions and
# account transfers move capital and do not belong to these budget rows.
BUDGET_CASH_TYPES = set(PAYOUT_TYPES) | {"OPERATION_TYPE_" + kind for kind in (
    "DIVIDEND_TRANSFER", "ACCRUING_VARMARGIN", "WRITING_OFF_VARMARGIN",
    "BROKER_FEE", "SERVICE_FEE", "MARGIN_FEE", "SUCCESS_FEE", "TRACK_MFEE",
    "TRACK_PFEE", "CASH_FEE", "OUT_FEE", "OUTPUT_PENALTY", "OVER_COM", "ADVICE_FEE",
    "OUT_STAMP_DUTY", "TAX", "TAX_PROGRESSIVE", "BENEFIT_TAX", "BENEFIT_TAX_PROGRESSIVE",
    "TAX_CORRECTION", "TAX_CORRECTION_PROGRESSIVE", "TAX_REPO", "TAX_REPO_PROGRESSIVE",
    "TAX_REPO_HOLD", "TAX_REPO_HOLD_PROGRESSIVE", "TAX_REPO_REFUND", "TAX_REPO_REFUND_PROGRESSIVE",
)}


# Account cash movements are external to portfolio performance. Trades and payouts
# cross the boundary of a single security but stay inside the brokerage account.
ROI_FLOW_KINDS = {
    **dict.fromkeys(PAYOUT_TYPES, "payout"),
    **{"OPERATION_TYPE_" + k: "buy" for k in ("BUY", "BUY_CARD", "BUY_MARGIN", "DELIVERY_BUY")},
    **{"OPERATION_TYPE_" + k: "sell" for k in ("SELL", "SELL_MARGIN", "DELIVERY_SELL", "BOND_REPAYMENT_FULL", "BOND_REPAYMENT")},
    **{"OPERATION_TYPE_" + k: "deposit" for k in ("INPUT", "INPUT_SWIFT", "INPUT_ACQUIRING", "INP_MULTI")},
    **{"OPERATION_TYPE_" + k: "withdrawal" for k in ("OUTPUT", "OUTPUT_SWIFT", "OUTPUT_ACQUIRING", "OUT_MULTI")},
    **{"OPERATION_TYPE_" + k: "cash_transfer" for k in ("TRANS_IIS_BS", "TRANS_BS_BS")},
    **{"OPERATION_TYPE_" + k: "transfer" for k in ("INPUT_SECURITIES", "OUTPUT_SECURITIES", "UNSPECIFIED")},
    "OPERATION_TYPE_BROKER_FEE": "fee",
}


def operations(api, account_id, start, end, types=None):
    params = {"accountId": account_id, "from": start.isoformat(), "to": end.isoformat(),
              "state": "OPERATION_STATE_EXECUTED", "limit": 500}
    if types:
        params["operationTypes"] = list(types)
    seen = set()
    while True:
        result = call(api, "OperationsService/GetOperationsByCursor", params)
        for item in result.get("items", []):
            if item.get("state", "OPERATION_STATE_EXECUTED") == "OPERATION_STATE_EXECUTED":
                yield item
        if not result.get("hasNext"):
            return
        cursor = result.get("nextCursor")
        if not cursor or cursor in seen:
            raise BrokerError("Банк вернул неполную историю. Синхронизация будет повторена.")
        seen.add(cursor)
        params["cursor"] = cursor


def fx_denomination(api, key, uid, catalog):
    if not key:
        return "?"
    entry = catalog.setdefault(key, {})
    if "denomination" not in entry:
        try:
            data = call(api, "InstrumentsService/CurrencyBy", {
                "idType": "INSTRUMENT_ID_TYPE_UID" if uid else "INSTRUMENT_ID_TYPE_FIGI", "id": key,
            }).get("instrument", {})
        except BrokerError:
            data = {}
        entry["denomination"] = (data.get("nominal") or {}).get("currency")
    return (entry["denomination"] or "?").upper()


def fx_leg(api, operation, catalog):
    """Identify the FX instrument separately from the broker's payment currency."""
    kind = operation.get("instrumentType", "").lower()
    if kind != "currency" and operation.get("instrumentKind") != "INSTRUMENT_TYPE_CURRENCY":
        return None, None
    side = operation.get("type", "")
    if side not in {"OPERATION_TYPE_BUY", "OPERATION_TYPE_SELL", "OPERATION_TYPE_BUY_CARD",
                    "OPERATION_TYPE_BUY_MARGIN", "OPERATION_TYPE_SELL_MARGIN"}:
        return None, None
    uid, figi = operation.get("instrumentUid"), operation.get("figi")
    unit = fx_denomination(api, uid or figi, uid, catalog)
    units = Decimal(operation.get("quantityDone") or
                    (int(operation.get("quantity", 0)) - int(operation.get("quantityRest", 0))))
    if units <= 0:
        return unit, None
    return unit.upper(), -units if "SELL" in side else units


def read_holdings(api, portfolio, limits, catalog):
    """Use the broker's instrument identity and keep freely available cash separate."""
    holdings = []
    metals = {"xau", "xag", "xpt", "xpd"}
    rates = {"rub": Decimal(1)}
    currency_quantities = {}
    for security in portfolio.get("positions", []):
        if not security.get("quantity") or not money(security["quantity"]):
            continue
        uid, figi = security.get("instrumentUid"), security.get("figi")
        key = uid or figi
        kind = security.get("instrumentType", "").lower()
        details = catalog.get(key, {})
        if key and ("exchange" not in details or kind == "etf" and not details.get("assetUid")):
            method = "CurrencyBy" if kind == "currency" else "GetInstrumentBy"
            try:
                info = call(api, "InstrumentsService/" + method, {
                    "idType": "INSTRUMENT_ID_TYPE_UID" if uid else "INSTRUMENT_ID_TYPE_FIGI",
                    "id": key,
                }).get("instrument", {})
            except BrokerError:
                info = {}
            details = {"assetUid": info.get("assetUid") or details.get("assetUid"), "isin": info.get("isin") or details.get("isin"),
                       "name": info.get("name") or details.get("name"), "ticker": info.get("ticker") or details.get("ticker"),
                       "exchange": info.get("exchange"), "denomination": (info.get("nominal") or {}).get("currency") or details.get("denomination")}
            catalog[key] = details
        price = security.get("currentPrice") or {}
        currency = price.get("currency", "").lower()
        quantity = money(security["quantity"])
        if kind == "currency":
            unit = (details.get("denomination") or "").lower()
            if unit and currency == "rub" and money(price) > 0:
                rates[unit] = money(price)
                currency_quantities[unit] = quantity
            continue
        ticker = details.get("ticker") or security.get("ticker")
        holding = {**details, "ticker": ticker, "instrument": ticker or figi or uid,
                   "uid": uid, "figi": figi, "kind": kind, "quantity": str(quantity),
                   "price": str(money(price)) if currency else None, "currency": currency or None}
        average = security.get("averagePositionPrice") or {}
        if (kind in {"share", "bond", "etf"} and quantity > 0 and currency
                and average.get("currency", "").lower() == currency and money(average) > 0):
            gain = money(price) - money(average)
            holding["averagePrice"] = str(money(average))
            holding["gainPercent"] = str(100 * gain / money(average))
            holding["priceGain"] = str(quantity * gain)
        coupon = security.get("currentNkd") or {}
        if kind == "bond" and coupon.get("currency", "").lower() == currency:
            holding["accrued"] = str(money(coupon))
        holdings.append(holding)
    for holding in holdings:
        rate = rates.get(holding["currency"])
        if rate is not None and holding["price"] is not None:
            holding["valueRub"] = str(Decimal(holding["quantity"]) * rate *
                                      (Decimal(holding["price"]) + Decimal(holding.get("accrued", 0))))
    if not limits.get("limitsLoadingInProgress"):
        blocked = {v["currency"].lower(): money(v) for v in limits.get("blocked", [])}
        for balance in limits.get("money", []):
            unit = balance["currency"].lower()
            free = money(balance)
            if blocked.get(unit, 0) > 0:
                free = position_cash(free, currency_quantities.get(unit), blocked[unit])
            if not free:
                continue
            rate = rates.get(unit)
            holdings.append({"kind": "metal" if unit in metals else "available_cash",
                             "instrument": unit.upper(), "name": unit.upper(),
                             "quantity": str(free), "grossQuantity": str(currency_quantities.get(unit, free)),
                             "price": str(rate) if rate else None,
                             "currency": "rub" if rate else None})
    return holdings


def annual_payouts(api, instrument, kind, end):
    """Per-security distributions over the trailing year, independent of account holdings."""
    day = end.astimezone(ZoneInfo("Europe/Moscow")).date()
    try:
        anniversary = day.replace(year=day.year - 1)
    except ValueError:  # Leap day.
        anniversary = date(day.year - 1, 2, 28)
    start = datetime.combine(anniversary + timedelta(days=1), datetime.min.time(),
                             tzinfo=ZoneInfo("Europe/Moscow")).astimezone(timezone.utc)
    if kind in {"etf", "share"}:
        method, rows_key, date_key, amount_key = "GetDividends", "dividends", "recordDate", "dividendNet"
    else:
        method, rows_key, date_key, amount_key = "GetBondCoupons", "events", "couponDate", "payOneBond"
    moscow = ZoneInfo("Europe/Moscow")
    year_end = datetime(day.year + 1, 1, 1, tzinfo=moscow).astimezone(timezone.utc)
    data = call(api, "InstrumentsService/" + method, {
        "instrumentId": instrument, "from": start.isoformat(), "to": year_end.isoformat(),
    })
    totals = {}
    scheduled = {}
    incomplete = False
    for row in data.get(rows_key, []):
        if row.get("dividendType", "").strip().casefold() in {"cancelled", "canceled", "return of capital"}:
            continue
        stamp = datetime.fromisoformat(row[date_key].replace("Z", "+00:00"))
        if not start <= stamp < year_end:
            continue
        payment = row[amount_key]
        currency = payment["currency"].upper()
        if not currency or not ("units" in payment or "nano" in payment):
            raise ValueError("Incomplete per-security payout")
        amount = money(payment)
        if not amount.is_finite() or amount < 0:
            raise ValueError("Invalid per-security payout")
        if stamp <= end:
            totals[currency] = totals.get(currency, Decimal(0)) + amount
        if kind in {"share", "etf"}:
            payment_date = row.get("paymentDate")
            if not payment_date:
                incomplete |= stamp > end
                continue
            pay_day = datetime.fromisoformat(payment_date.replace("Z", "+00:00")).astimezone(moscow).date()
        else:
            pay_day = stamp.astimezone(moscow).date()
        if not day < pay_day or pay_day.year != day.year:
            continue
        # Today's holdings cannot establish entitlement to a past record date.
        if kind in {"share", "etf"} and stamp <= end:
            incomplete = True
            continue
        if kind == "bond":
            if amount <= 0 or row.get("fixDate") and row["fixDate"][:10] <= day.isoformat():
                incomplete = True
                continue
        daily = scheduled.setdefault(pay_day.isoformat(), {})
        daily[currency] = daily.get(currency, Decimal(0)) + amount
    return {
        "asOf": day.isoformat(),
        "amounts": {c: str(v) for c, v in totals.items()},
        "calendarYear": {
            "complete": not incomplete,
            "payments": [{"day": d, "amounts": {c: str(v) for c, v in amounts.items()}}
                         for d, amounts in sorted(scheduled.items())],
        },
    }


def fund_calendar(api, position, instrument, end):
    day = end.astimezone(ZoneInfo("Europe/Moscow")).date().isoformat()
    policy = ""
    if position.get("assetUid"):
        try:
            asset = call(api, "InstrumentsService/GetAssetBy", {"id": position["assetUid"]}).get("asset") or {}
            policy = ((asset.get("security") or {}).get("etf") or {}).get("paymentType", "").strip().casefold()
        except BrokerError:
            pass
    accumulating = {"accumulation", "accumulating", "reinvestment", "реинвестирование", "накопление", "капитализация"}
    # Public fund terms and ISIN, not a ticker alias or an inference from a blank calendar.
    # https://cfpro.ru/fund/TMON.html
    if policy in accumulating or (not policy and position.get("isin") == "RU000A106DL2"):
        return {"asOf": day, "amounts": {}, "policy": "accumulating",
                "calendarYear": {"complete": True, "payments": []}}
    calendar = annual_payouts(api, instrument, "etf", end)
    if policy not in {"income", "distribution", "distributing", "выплата", "выплата дохода", "распределение"}:
        calendar["calendarYear"]["complete"] = False
    calendar["policy"] = policy or "unknown"
    return calendar


def add_annual_payouts(api, positions, cache, attempted, end):
    day = end.astimezone(ZoneInfo("Europe/Moscow")).date()
    earliest = (day - timedelta(days=7)).isoformat()
    for position in positions:
        instrument = position.get("uid") or position.get("figi")
        kind = position["kind"]
        if not instrument or kind not in {"share", "bond", "etf"}:
            continue
        snapshot = cache.get(instrument)
        if instrument not in attempted and (not snapshot or snapshot["asOf"] != day.isoformat() or "calendarYear" not in snapshot):
            attempted.add(instrument)
            try:
                snapshot = fund_calendar(api, position, instrument, end) if kind == "etf" else annual_payouts(api, instrument, kind, end)
                cache[instrument] = snapshot
            except (BrokerError, ValueError, KeyError, TypeError, InvalidOperation):
                # Pricing and account balances still sync if the calendar is temporarily unavailable.
                pass
        if snapshot and earliest <= snapshot["asOf"] <= day.isoformat():
            position["annualPayouts"] = snapshot


def horizon_coupons(api, key, day, maturity, frequency, currency):
    """Confirm coupon periods through year-end, including the next period spanning Dec 31."""
    start = day.isoformat()
    end = min(f"{day.year}-12-31", maturity) if maturity else f"{day.year}-12-31"
    try:
        response = call(api, "InstrumentsService/GetBondCoupons", {
            "instrumentId": key, "from": start+"T00:00:00Z", "to": f"{day.year+2}-01-01T00:00:00Z"})
        events = sorted(response.get("events", []), key=lambda e:e["couponDate"])
        if not events and frequency == 0:
            return {"payments": [], "accruedAtEnd": "0"}
        payments = []
        covered = start
        accrued = None
        for e in events:
            begin, stop, payday = e["couponStartDate"][:10], e["couponEndDate"][:10], e["couponDate"][:10]
            if payday <= start:
                continue
            if begin > covered or stop < begin:
                return None
            pay = e.get("payOneBond") or {}
            amount = money(pay) if pay.get("currency") == currency else None
            if payday <= end:
                if amount is None or amount <= 0:
                    return None
                payment = {"day": payday, "amount": str(amount)}
                if e.get("fixDate") and e["fixDate"][:10] <= start:
                    payment["recordDay"] = e["fixDate"][:10]
                payments.append(payment)
            if stop >= end and payday >= end:
                if payday == end or begin == end:
                    accrued = "0"
                elif amount is not None and amount > 0 and begin < end <= stop and stop > begin:
                    elapsed = (date.fromisoformat(end)-date.fromisoformat(begin)).days
                    length = (date.fromisoformat(stop)-date.fromisoformat(begin)).days
                    accrued = str(amount * elapsed / length)
                return {"payments": payments, "accruedAtEnd": accrued}
            covered = max(covered, stop)
        return None
    except (BrokerError, KeyError, ValueError, TypeError, InvalidOperation):
        return None


def bond_projection(api, position, day):
    """Forward cash flows per bond, all in the currency of its current principal."""
    key = position.get("uid") or position["figi"]
    info = call(api, "InstrumentsService/BondBy", {
        "id": key, "idType": "INSTRUMENT_ID_TYPE_UID" if position.get("uid") else "INSTRUMENT_ID_TYPE_FIGI",
    }).get("instrument", {})
    nominal = info.get("nominal") or {}
    face = money(nominal)
    currency = nominal.get("currency")
    maturity = (info.get("maturityDate") or "")[:10]
    start = day.isoformat()
    report = {"asOf": start, "terms": None, "maturity": maturity, "currency": currency,
              "nominal": str(face) if currency and face.is_finite() and face > 0 else None}

    def unknown(message):
        return {**report, "reason": message}

    # This horizon concerns principal only. The coupon calendar is checked separately.
    horizon_end = f"{day.year}-12-31"
    offer_day = (info.get("callDate") or "")[:10]
    principal = None
    if (report["nominal"] and maturity > start and not info.get("indexedNominalFlag")
            and info.get("bondType") != "BOND_TYPE_REPLACED" and not (start < offer_day <= horizon_end)):
        if not info.get("amortizationFlag"):
            principal = [{"day": maturity, "amount": str(face)}] if maturity <= horizon_end else []
        else:
            request = {"instrumentId": key, "from": start+"T00:00:00Z",
                       "to": (date.fromisoformat(maturity)+timedelta(days=1)).isoformat()+"T00:00:00Z", "type": "EVENT_TYPE_MTY"}
            try:
                events_data = call(api, "InstrumentsService/GetBondEvents", request)["events"]
                schedule = []
                for event in events_data:
                    if event.get("eventType") != "EVENT_TYPE_MTY":
                        continue
                    pay_day = (event.get("payDate") or event["eventDate"])[:10]
                    if not start < pay_day <= maturity:
                        continue
                    payment = event["payOneBond"]
                    if payment.get("currency") != currency or money(payment) <= 0 or (event.get("fixDate") or "9999")[:10] <= start:
                        break
                    schedule.append({"day": pay_day, "amount": str(money(payment))})
                else:
                    if sum(Decimal(e["amount"]) for e in schedule) == face:
                        principal = [e for e in schedule if e["day"] <= horizon_end]
            except (BrokerError, KeyError, TypeError, ValueError, InvalidOperation):
                pass
    report["yearEnd"] = {"version": 2, "through": horizon_end, "principal": principal,
                         "coupons": horizon_coupons(api, key, day, maturity, info.get("couponQuantityPerYear"), currency)
                         if report["nominal"] else None}
    if info.get("perpetualFlag"):
        return unknown("У бессрочного выпуска нет даты погашения.")
    if not report["nominal"] or maturity <= start:
        return unknown("Нет остаточного номинала или будущей даты погашения.")
    if info.get("indexedNominalFlag") or info.get("bondType") == "BOND_TYPE_REPLACED":
        return unknown("Будущие платежи в валюте расчёта зависят от индексации или условий замещения.")

    offer_date = (info.get("callDate") or "")[:10]
    offer = start < offer_date < maturity
    horizon = offer_date if offer else maturity
    if offer:
        report["offer"] = offer_date
    if info.get("floatingCouponFlag"):
        return unknown("Плавающий купон: для будущих платежей требуется сценарий ставки.")

    request = {"instrumentId": key, "from": start + "T00:00:00Z",
               "to": (date.fromisoformat(maturity) + timedelta(days=1)).isoformat()+"T00:00:00Z"}
    def events(kind):
        return call(api, "InstrumentsService/GetBondEvents", {**request, "type": kind}).get("events", [])

    def event_cash(row):
        pay = row.get("payOneBond") or {}
        if currency != pay.get("currency"):
            return None
        value = money(pay)
        return value if value.is_finite() and value > 0 else None

    try:
        coupons = call(api, "InstrumentsService/GetBondCoupons", request).get("events", [])
        coupons = sorted((row for row in coupons if row["couponDate"][:10] > start), key=lambda row:row["couponDate"])
        # The published schedule must reach the horizon, including a coupon period that straddles an offer.
        if not (info.get("couponQuantityPerYear") == 0 and not coupons):
            if not coupons or coupons[-1]["couponDate"][:10] < horizon or coupons[0]["couponStartDate"][:10] > start:
                return unknown("Купонный график не покрывает весь срок.")
        payments = []
        previous = None
        for row in coupons:
            payment_day = row["couponDate"][:10]
            number = int(row["couponNumber"])
            if previous is not None and number != previous + 1:
                return unknown("В купонном графике пропущен период.")
            if payment_day > horizon:
                break
            previous = number
            if row.get("fixDate") and row["fixDate"][:10] <= start:
                continue
            amount = event_cash(row)
            if row.get("couponType") not in {"COUPON_TYPE_FIX", "COUPON_TYPE_CONSTANT"} or amount is None:
                return unknown("Ставка, сумма или валюта будущего купона не подтверждена.")
            payments.append({"day": payment_day, "amount": str(amount), "kind": "coupon"})

        if info.get("amortizationFlag"):
            principal = Decimal(0)
            for row in events("EVENT_TYPE_MTY"):
                pay_day = (row.get("payDate") or row.get("eventDate") or "")[:10]
                if row.get("eventType") != "EVENT_TYPE_MTY" or not start < pay_day <= maturity:
                    continue
                amount = event_cash(row)
                if amount is None:
                    return unknown("Неизвестна сумма амортизации.")
                principal += amount
                if pay_day <= horizon and not (row.get("fixDate") and row["fixDate"][:10] <= start):
                    payments.append({"day": pay_day, "amount": str(amount), "kind": "principal"})
            if principal != face:
                return unknown("График амортизации не сходится с остаточным номиналом.")
        elif not offer:
            payments.append({"day": maturity, "amount": str(face), "kind": "principal"})

        if offer:
            candidates = [row for row in events("EVENT_TYPE_CALL") if row.get("eventType") == "EVENT_TYPE_CALL"
                          and (row.get("eventDate") or "")[:10] == horizon]
            if len(candidates) != 1 or event_cash(candidates[0]) is None:
                return unknown("Нет подтверждённой цены исполнения оферты.")
            row = candidates[0]
            if row.get("fixDate") and row["fixDate"][:10] <= start:
                return unknown("Дата фиксации прав по оферте прошла.")
            offer_pay = (row.get("payDate") or row.get("eventDate") or "")[:10]
            if offer_pay < horizon:
                return unknown("Дата оплаты по оферте не согласована с датой исполнения.")
            if any(p["kind"] == "principal" and p["day"] == horizon for p in payments):
                return unknown("Не подтверждён порядок амортизации и выкупа в дату оферты.")
            payments.append({"day": offer_pay, "amount": str(event_cash(row)), "kind": "offer"})
    except (BrokerError, KeyError, TypeError, ValueError, InvalidOperation):
        return unknown("Брокер не предоставил полный график платежей.")
    report["terms"] = {"currency": currency, "maturity": horizon, "horizon": "offer" if offer else "maturity",
                       "payments": sorted(payments, key=lambda payment:payment["day"])}
    return report


def apply_confirmed_coupons(conn, owner, aid, position, today, complete_history):
    projection = position.get("bondProjection") or {}
    schedule = projection.get("yearEnd") or {}
    coupons = schedule.get("coupons")
    if coupons is None:
        return
    keys = [position.get(k) for k in ("uid", "figi") if position.get(k)]
    payments = []
    complete = True
    for e in coupons["payments"]:
        record = e.get("recordDay")
        if record:
            # A dated holding and no subsequent unit-changing events establish
            # entitlement. Leave a settlement buffer before the register closes.
            cutoff = date.fromisoformat(record)-timedelta(days=7)
            eligible = complete_history and bool(keys) and conn.execute("""
                WITH prior AS (
                    SELECT day, p->>'quantity' AS qty FROM wealth_broker_daily
                    CROSS JOIN LATERAL jsonb_array_elements(positions) AS p
                    WHERE user_id=%s AND account_id=%s AND day<=%s
                      AND (p->>'uid'=ANY(%s) OR p->>'figi'=ANY(%s))
                    ORDER BY day DESC LIMIT 1
                )
                SELECT EXISTS (SELECT FROM prior WHERE qty::numeric=%s AND NOT EXISTS (
                    SELECT FROM tinvest_movements m WHERE m.user_id=%s AND m.account_id=%s
                    AND (m.occurred_at AT TIME ZONE 'Europe/Moscow')::date>=least(prior.day,%s::date)
                    AND ((m.instrument_key=ANY(%s) OR nullif(m.ticker,'')=%s) AND NOT(m.operation_type=ANY(%s))
                         OR nullif(m.instrument_key,'') IS NULL AND m.operation_type=ANY(%s))))""",
                (owner, aid, date.fromisoformat(record), keys, keys, Decimal(position["quantity"]), owner, aid, cutoff, keys,
                 position.get("ticker") or "", list(PAYOUT_TYPES),
                 [k for k,v in ROI_FLOW_KINDS.items() if v=="transfer"])).fetchone()[0]
            if not eligible:
                complete = False
                continue
        payments.append({"day":e["day"],"amounts":{projection["currency"].upper():e["amount"]}})
    prior = position.get("annualPayouts")
    position["annualPayouts"] = {**(prior or {}), "asOf": today.isoformat(),
        "trailingComplete": bool(prior and prior.get("trailingComplete", True) and prior["asOf"] == today.isoformat()),
        "calendarYear": {"payments": payments, "complete": complete}}


def sync(conn, owner, api, previous):
    # Serialize even callers outside the scheduler before obtaining any observations.
    conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))", ("wealth-cash:"+str(owner),))
    revision = str(uuid4())
    end = datetime.now(timezone.utc)
    available = accounts(api)
    conn.execute("UPDATE tinvest_accounts SET active=false WHERE user_id=%s", (owner,))
    catalog = {}
    rate_history = HistoricalRates(conn)
    payout_cache = {}
    bond_cache = {}
    valuation_day = end.astimezone(ZoneInfo("Europe/Moscow")).date()
    attempted = set()
    quote_cache, session_cache = {}, {}
    for (saved,) in conn.execute("SELECT positions FROM tinvest_accounts WHERE user_id=%s", (owner,)):
        for row in saved:
            key = row.get("uid") or row.get("figi")
            saved_terms = row.get("bondProjection")
            if key and saved_terms and (saved_terms.get("yearEnd") or {}).get("version") == 2 and saved_terms.get("asOf") == valuation_day.isoformat():
                bond_cache[key] = saved_terms
            snapshot = row.get("annualPayouts")
            if key and snapshot and snapshot["asOf"] > payout_cache.get(key, {}).get("asOf", ""):
                payout_cache[key] = snapshot
            if row.get("name") and row.get("ticker"):
                catalog[row.get("uid") or row.get("figi")] = {k: row[k] for k in ("name", "ticker", "exchange", "denomination", "isin", "assetUid") if k in row}
    for account in available:
        aid = account["id"]
        attempt = datetime.now(timezone.utc)
        portfolio = call(api, "OperationsService/GetPortfolio", {"accountId": aid, "currency": "RUB"})
        total = portfolio["totalAmountPortfolio"]
        existing = conn.execute("SELECT synced_at,income_since,cash_history_complete,cash_history_before,cash_availability FROM tinvest_accounts WHERE user_id=%s AND account_id=%s",
                                (owner, aid)).fetchone()
        start = min(previous, existing[0]) - timedelta(days=7) if previous and existing else end - timedelta(days=90)
        limits = call(api, "OperationsService/GetPositions", {"accountId": aid})
        try:
            withdrawal = call(api, "OperationsService/GetWithdrawLimits", {"accountId": aid})
        except BrokerError:
            withdrawal = None
        observed = datetime.now(timezone.utc)
        positions = read_holdings(api, portfolio, limits, catalog)
        cash = build_cash(limits, portfolio, withdrawal, account.get("type"), catalog=catalog)
        if observed-attempt > timedelta(seconds=60):
            cash = cash_snapshot.unavailable("unknown", "Запросы брокера разошлись по времени. Повтори обновление.")
        evidence = cash_snapshot.snapshot(cash, existing[4] if existing else None, revision,
                                          observed.isoformat(), attempt.isoformat())
        add_annual_payouts(api, positions, payout_cache, attempted, end)
        for position in positions:
            key = position.get("uid") or position.get("figi")
            if position["kind"] != "bond" or not key:
                continue
            if key not in bond_cache:
                try:
                    bond_cache[key] = bond_projection(api, position, valuation_day)
                except (BrokerError, KeyError, TypeError, ValueError, InvalidOperation):
                    continue
            position["bondProjection"] = bond_cache[key]
        try:
            attach_quote_dates(positions, end, quote_cache, session_cache, lambda method, payload: call(api, method, payload), money)
        except (BrokerError, TypeError, ValueError, KeyError):
            pass  # A dated market quote or exchange calendar can be independently unavailable.
        opened = account.get("openedDate")
        opened_at = datetime.fromisoformat(opened.replace("Z", "+00:00")) if opened else None
        cash_complete = bool(existing and existing[2])
        history_before = existing[3] if existing and existing[3] else start
        conn.execute("""INSERT INTO tinvest_accounts(user_id,account_id,name,total,currency,synced_at,account_type,positions,asset_classes)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(user_id,account_id) DO UPDATE SET
            name=excluded.name,total=excluded.total,currency=excluded.currency,active=true,synced_at=excluded.synced_at,account_type=excluded.account_type,positions=excluded.positions,asset_classes=excluded.asset_classes""",
            (owner, aid, account.get("name") or "Брокерский счёт", money(total), total["currency"], end, account.get("type"), Jsonb(positions), Jsonb(asset_classes(portfolio))))
        # Replace the same interval atomically. The broker may change operation IDs or cancel a movement.
        conn.execute("""DELETE FROM tinvest_movements WHERE user_id=%s AND account_id=%s
                        AND occurred_at BETWEEN %s AND %s""", (owner, aid, start, end))
        def save_movement(item):
            payment = item.get("payment") or {}
            unit, units = fx_leg(api, item, catalog)
            conn.execute("""INSERT INTO tinvest_movements(user_id,account_id,operation_id,occurred_at,
                  operation_type,name,ticker,amount,currency,instrument_key,fx_unit,fx_quantity,execution) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                  ON CONFLICT(user_id,account_id,operation_id) DO UPDATE SET
                  occurred_at=excluded.occurred_at,operation_type=excluded.operation_type,name=excluded.name,
                  ticker=excluded.ticker,amount=excluded.amount,currency=excluded.currency,instrument_key=excluded.instrument_key,
                  fx_unit=excluded.fx_unit,fx_quantity=excluded.fx_quantity,execution=excluded.execution""",
                  (owner, aid, item["id"], item["date"], item["type"], item.get("name") or item["type"],
                   item.get("ticker") or "", money(payment) if payment else None, payment.get("currency"),
                   item.get("instrumentUid") or item.get("figi"), unit, units, Jsonb(execution_details(item, catalog, money))))

        if not existing or not existing[1]:
            since = opened_at or end - timedelta(days=90)
            cursor_date = since
            while cursor_date < start:
                until = min(cursor_date + timedelta(days=365), start)
                for item in operations(api, aid, cursor_date, until, PAYOUT_TYPES):
                    if item["type"] in PAYOUT_TYPES:
                        save_movement(item)
                cursor_date = until
            conn.execute("UPDATE tinvest_accounts SET income_since=%s WHERE user_id=%s AND account_id=%s",
                         (since.date(), owner, aid))
        while start < end:
            until = min(start + timedelta(days=30), end)
            for item in operations(api, aid, start, until):
                save_movement(item)
            start = until
        if opened_at and not cash_complete:
            # Backfill behind the live overlap. A bounded batch commits with current
            # balances and resumes from the cursor, even for accounts open for years.
            for _ in range(4):
                if history_before <= opened_at:
                    break
                lower = max(opened_at, history_before - timedelta(days=90))
                try:
                    with conn.transaction():
                        conn.execute("""DELETE FROM tinvest_movements WHERE user_id=%s AND account_id=%s
                            AND occurred_at BETWEEN %s AND %s""", (owner, aid, lower, history_before))
                        for operation in operations(api, aid, lower, history_before):
                            save_movement(operation)
                except BrokerError:
                    break
                history_before = lower
            cash_complete = history_before <= opened_at
            conn.execute("""UPDATE tinvest_accounts SET cash_history_complete=%s,cash_history_before=%s
                            WHERE user_id=%s AND account_id=%s""", (cash_complete, history_before, owner, aid))
        if cash_complete and existing:
            # Upgrade completed legacy imports one bounded interval at a time. Replacing
            # the whole interval retains the broker's deduplication/cancellation semantics.
            legacy = conn.execute("""SELECT max(occurred_at) FROM tinvest_movements
                WHERE user_id=%s AND account_id=%s AND execution IS NULL""", (owner, aid)).fetchone()[0]
            if legacy:
                lower = legacy - timedelta(days=30)
                try:
                    with conn.transaction():
                        conn.execute("""DELETE FROM tinvest_movements WHERE user_id=%s AND account_id=%s
                            AND occurred_at BETWEEN %s AND %s""", (owner, aid, lower, legacy))
                        for operation in operations(api, aid, lower, legacy):
                            save_movement(operation)
                except BrokerError:
                    pass  # The old journal stays intact; retry after the next scheduled sync.
        for position in positions:
            if position["kind"] == "bond":
                apply_confirmed_coupons(conn, owner, aid, position, valuation_day, cash_complete)
        if cash_complete:
            # An old instrument may be temporarily unavailable during history import.
            unresolved = conn.execute("""SELECT DISTINCT instrument_key FROM tinvest_movements
                WHERE user_id=%s AND account_id=%s AND fx_unit='?' AND instrument_key IS NOT NULL""", (owner, aid))
            for (key,) in unresolved:
                unit = fx_denomination(api, key, len(key) == 36, catalog)
                if unit != "?":
                    conn.execute("""UPDATE tinvest_movements SET fx_unit=%s WHERE user_id=%s AND account_id=%s
                        AND instrument_key=%s AND fx_unit='?'""", (unit, owner, aid, key))
            enrich_cash(conn, owner, aid, positions, rate_history)
        conn.execute("UPDATE tinvest_accounts SET positions=%s,cash_availability=%s WHERE user_id=%s AND account_id=%s",
                     (Jsonb(positions), Jsonb(evidence), owner, aid))
        conn.execute("""INSERT INTO wealth_broker_daily(user_id,account_id,day,amount,currency,observed_at,positions)
            VALUES(%s,%s,(%s AT TIME ZONE 'Europe/Moscow')::date,%s,%s,%s,%s)
            ON CONFLICT(user_id,account_id,day) DO UPDATE SET amount=excluded.amount,
            currency=excluded.currency,observed_at=excluded.observed_at,positions=excluded.positions""",
            (owner,aid,end,money(total),total["currency"],end,Jsonb(positions)))

    # Non-RUB distributions, commissions and trades also need the rate of their day
    # for period returns, even when that day contains no cash acquisition.
    if rate_history.request_budget:
        missing_days = conn.execute("""WITH required(day) AS (
                SELECT day FROM wealth_broker_daily WHERE user_id=%s
                UNION SELECT (occurred_at AT TIME ZONE 'Europe/Moscow')::date FROM tinvest_movements WHERE user_id=%s
            ) SELECT day FROM required LEFT JOIN wealth_historical_fx ON requested_day=day
            WHERE requested_day IS NULL ORDER BY day DESC LIMIT %s""", (owner, owner, rate_history.request_budget)).fetchall()
        for (day,) in missing_days:
            rate_history(day)


@router.post("/connect")
def connect_broker(body: Credentials):
    token = body.token.get_secret_value().strip()
    if not 16 <= len(token) <= 512 or not token.isascii() or not token.isprintable() or " " in token:
        raise HTTPException(422, "Проверь формат токена.")
    try:
        with client(token) as api:
            if not accounts(api):
                raise BrokerError("Нет доступных открытых счетов с правом чтения.")
    except BrokerError as exc:
        raise HTTPException(400, str(exc)) from None
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        conn.execute("""INSERT INTO tinvest_connections(user_id,token_cipher)
            VALUES(%s,pgp_sym_encrypt(%s,%s,'cipher-algo=aes256')) ON CONFLICT(user_id) DO UPDATE SET
            token_cipher=excluded.token_cipher,last_sync=NULL,next_sync=now(),error=NULL""", (owner, token, encryption_key()))
    return {"ok": True}


@router.delete("/connect")
def disconnect():
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        conn.execute("DELETE FROM tinvest_connections WHERE user_id=%s", (owner,))
    return {"ok": True}


def connection_status(cur, owner):
    status = cur.execute("SELECT last_sync,error FROM tinvest_connections WHERE user_id=%s", (owner,)).fetchone()
    return {"connected": status is not None, "last_sync": status and status["last_sync"],
            "error": status and status["error"]}


@router.get("/status")
def status():
    owner = get_or_create_default_user_id()
    with db_connection() as conn, conn.cursor(row_factory=dict_row) as cur:
        return connection_status(cur, owner)


@router.get("/overview")
def overview(offset: Offset = 0, q: Search = "", account: str = "", kind: str = "", currency: str = "",
             direction: Direction = "", since: date | None = None, until: date | None = None, sort: Sort = "newest"):
    owner = get_or_create_default_user_id()
    clauses, values = history_window("m.occurred_at", "m.amount", direction, since, until)
    for column, value in (("m.account_id", account), ("m.operation_type", kind), ("m.currency", currency.lower())):
        if value:
            clauses.append(f"{column}=%s")
            values.append(value)
    term = q.strip()
    if term:
        clauses.append("""(strpos(lower(concat_ws(' ',m.name,m.ticker,a.name,m.currency,m.operation_type)),lower(%s))>0
                           OR strpos(m.amount::text,%s)>0)""")
        values.extend([term, term.replace(",", ".").replace(" ", "")])
    order = order_by(sort, "m.occurred_at", "m.amount", "m.account_id,m.operation_id", "m.currency")
    with db_connection() as conn, conn.cursor(row_factory=dict_row) as cur:
        status = connection_status(cur, owner)
        all_accounts = cur.execute("""SELECT account_id,name,total,currency,synced_at,active FROM tinvest_accounts
            WHERE user_id=%s ORDER BY name,account_id""", (owner,)).fetchall()
        types = cur.execute("""SELECT operation_type AS value,min(name) AS label FROM tinvest_movements
            WHERE user_id=%s GROUP BY operation_type ORDER BY label,value""", (owner,)).fetchall()
        currencies = cur.execute("""SELECT DISTINCT currency FROM tinvest_movements
            WHERE user_id=%s AND currency IS NOT NULL ORDER BY currency""", (owner,)).fetchall()
        movements = cur.execute("""SELECT m.account_id,m.operation_id,m.occurred_at,m.name,m.operation_type,
            m.ticker,m.amount,m.currency,a.name AS account FROM tinvest_movements m
            JOIN tinvest_accounts a USING(user_id,account_id) WHERE m.user_id=%s""" + where(clauses)
            + f" ORDER BY {order} LIMIT 51 OFFSET %s", [owner, *values, offset]).fetchall()
    return {**status, "accounts": [a for a in all_accounts if a["active"]], "items": movements[:50],
            "filter_accounts": [{"value": a["account_id"], "label": a["name"]} for a in all_accounts],
            "types": types, "currencies": [c["currency"] for c in currencies], "has_more": len(movements) > 50}

@router.get("/balances")
def balance_view(request: Request):
    owner = get_or_create_default_user_id()
    def version():
        with db_connection() as conn:
            return balance_snapshot.revision(conn, owner)
    snapshot = balance_snapshot.read_snapshot(owner, version, lambda: balances(owner=owner, with_revision=True))
    return balance_snapshot.snapshot_response(snapshot, request.headers)


def balances(*, owner=None, with_revision=False):
    owner = owner or get_or_create_default_user_id()
    with db_connection() as conn, conn.cursor(row_factory=dict_row) as cur:
        version = None
        if with_revision:
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            version = balance_snapshot.revision(conn, owner)
        items = cur.execute("""WITH normalized AS (
              SELECT bank, CASE WHEN bank='vtb' AND card_suffix='1646' THEN '2674' ELSE card_suffix END AS card_suffix,
                     balance_kopecks,received_at,event_id FROM sms_events
              WHERE user_id=%s AND balance_kopecks IS NOT NULL AND card_suffix IS NOT NULL
            ), latest AS (
              SELECT DISTINCT ON (bank,card_suffix) bank,card_suffix,balance_kopecks,received_at FROM normalized
              ORDER BY bank,card_suffix,received_at DESC,event_id DESC
            ), sources AS (
              SELECT 'broker:'||account_id AS id,name,total AS amount,synced_at AS observed_at,
                     'broker' AS origin,account_type,positions,asset_classes,income_since,cash_history_complete AS roi_complete, cash_history_before AS roi_since,cash_availability FROM tinvest_accounts
              WHERE user_id=%s AND active AND lower(currency)='rub'
              UNION ALL SELECT bank||':'||card_suffix,
                (CASE bank WHEN 'vtb' THEN 'ВТБ' ELSE 'Т-Банк' END)||' •'||card_suffix,
                balance_kopecks/100.0,received_at,bank,NULL,'[]'::jsonb,'{}'::jsonb,NULL,false,NULL,NULL FROM latest)
            SELECT s.*,l.asset_id,g.purpose FROM sources s LEFT JOIN wealth_source_links l
              ON l.user_id=%s AND l.source_id=s.id LEFT JOIN wealth_broker_goals g
              ON g.user_id=%s AND 'broker:'||g.account_id=s.id ORDER BY s.origin,s.name,s.id""", (owner,owner,owner,owner)).fetchall()
        cash_snapshot.attach_cash(cur, owner, items)
        by_id = {s["id"]: s for s in items}
        for source in items:
            source["month_ends"] = {}
            source["payouts"] = []
            source["trades"] = []
            if source["origin"] == "broker":
                source["month_starts"] = {}
                source["roi_flows"] = []
        month_ends = cur.execute("""WITH observations AS (
            SELECT 'broker:'||account_id AS id, day, amount, positions, observed_at
            FROM wealth_broker_daily WHERE user_id=%s AND lower(currency)='rub'
            UNION ALL
            SELECT bank||':'||(CASE WHEN bank='vtb' AND card_suffix='1646' THEN '2674' ELSE card_suffix END),
              (received_at AT TIME ZONE 'Europe/Moscow')::date,balance_kopecks/100.0,NULL,received_at
            FROM sms_events WHERE user_id=%s AND balance_kopecks IS NOT NULL AND card_suffix IS NOT NULL
        ) SELECT DISTINCT ON (id,to_char(day,'YYYY-MM')) id,to_char(day,'YYYY-MM') AS month,amount,positions,observed_at
          FROM observations ORDER BY id,to_char(day,'YYYY-MM'),observed_at DESC,amount DESC""", (owner,owner))
        for row in month_ends:
            if row["id"] in by_id:
                by_id[row["id"]]["month_ends"][row["month"]] = {"amount":row["amount"], "positions":row["positions"], "observed_at":row["observed_at"]}
        history = cur.execute("""SELECT 'broker:'||d.account_id AS id, d.day, marks.security_value
            FROM wealth_broker_daily d
            JOIN tinvest_accounts a USING(user_id,account_id)
            CROSS JOIN LATERAL (
                SELECT CASE WHEN count(*)=count(v.amount) THEN coalesce(sum(v.amount),0) END AS security_value
                FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.positions)='array' THEN d.positions ELSE '[]'::jsonb END) p
                CROSS JOIN LATERAL (
                    SELECT CASE WHEN p->>'kind'='bond' AND nullif(p->>'accrued','') IS NULL THEN NULL
                        WHEN nullif(p->>'valueRub','')::numeric <> 0 THEN (p->>'valueRub')::numeric
                        WHEN lower(p->>'currency')='rub' AND nullif(p->>'price','')::numeric > 0
                        THEN (p->>'quantity')::numeric * ((p->>'price')::numeric + coalesce(nullif(p->>'accrued','')::numeric,0))
                        END AS amount
                ) v
                WHERE coalesce(p->>'kind','') NOT IN ('available_cash','currency')
                  AND (nullif(p->>'quantity','')::numeric IS DISTINCT FROM 0::numeric)
            ) marks
            WHERE d.user_id=%s AND a.active AND lower(d.currency)='rub'
              AND jsonb_typeof(d.positions)='array' ORDER BY d.day""", (owner,))
        for row in history:
            if source := by_id.get(row["id"]):
                source.setdefault("value_history", {})[row["day"].isoformat()] = row["security_value"]
        starts = cur.execute("""SELECT DISTINCT ON (account_id, to_char(day,'YYYY-MM'))
              'broker:'||account_id AS id, to_char(day,'YYYY-MM') AS month, amount, positions, observed_at
            FROM wealth_broker_daily WHERE user_id=%s AND lower(currency)='rub'
            ORDER BY account_id,to_char(day,'YYYY-MM'),observed_at""", (owner,))
        for row in starts:
            source = by_id.get(row.pop("id"))
            if source is not None:
                source["month_starts"][row.pop("month")] = row
                if not source.get("roi_since"):
                    source["roi_since"] = source["income_since"] if source["roi_complete"] and source["income_since"] else row["observed_at"]
        # A month can begin with a total-only snapshot. Keep the first priced holding
        # for each instrument and identifier generation, without exporting daily portfolios.
        priced_starts = cur.execute("""WITH positions AS (
                SELECT d.account_id,to_char(d.day,'YYYY-MM') AS month,d.observed_at,p,
                       coalesce(nullif(p->>'uid',''),nullif(p->>'figi',''),nullif(p->>'instrument',''),p->>'ticker') AS identity
                FROM wealth_broker_daily d CROSS JOIN LATERAL jsonb_array_elements(
                    CASE WHEN jsonb_typeof(d.positions)='array' THEN d.positions ELSE '[]'::jsonb END) p
                WHERE d.user_id=%s AND lower(d.currency)='rub'
            ) SELECT DISTINCT ON (account_id,month,p->>'kind',identity)
                'broker:'||account_id AS id,month,observed_at,p->>'uid' AS uid,p->>'figi' AS figi,
                p->>'instrument' AS instrument,p->>'ticker' AS ticker,p->>'kind' AS kind,
                p->>'quantity' AS quantity,p->>'valueRub' AS "valueRub",p->>'price' AS price,
                p->>'currency' AS currency,p->>'accrued' AS accrued
            FROM positions
            WHERE identity IS NOT NULL AND nullif(p->>'quantity','')::numeric>0
              AND (nullif(p->>'price','') IS NULL OR (p->>'price')::numeric>0)
              AND (
                nullif(p->>'valueRub','')::numeric>0 OR
                (p->>'valueRub' IS NULL AND lower(p->>'currency')='rub' AND nullif(p->>'price','')::numeric>0) OR
                (p->>'kind'='available_cash' AND p->>'instrument'='RUB'))
            ORDER BY account_id,month,p->>'kind',identity,observed_at""", (owner,))
        for row in priced_starts:
            source = by_id.get(row.pop("id"))
            if source is not None:
                month = row.pop("month")
                source.setdefault("position_starts", {}).setdefault(month, []).append(row)
        flows = cur.execute("""SELECT 'broker:'||m.account_id AS id, m.occurred_at AS at, m.operation_type,
                m.operation_id, m.execution, coalesce(nullif(m.instrument_key,''),parent.instrument_key) AS instrument_key,
                coalesce(nullif(m.ticker,''),parent.ticker,'') AS ticker, lower(m.currency) AS currency, m.amount, m.fx_unit, m.fx_quantity,
                CASE WHEN lower(m.currency)='rub' THEN m.amount ELSE
                    m.amount*(fx.rates->>upper(m.currency))::numeric END AS amount_rub
            FROM tinvest_movements m JOIN tinvest_accounts a USING(user_id,account_id)
            LEFT JOIN tinvest_movements parent ON
                parent.user_id=m.user_id AND parent.account_id=m.account_id
                AND parent.operation_id=m.execution->>'parent_operation_id'
                AND nullif(m.instrument_key,'') IS NULL AND m.operation_type=ANY(%s)
            LEFT JOIN wealth_historical_fx fx ON fx.requested_day=(m.occurred_at AT TIME ZONE 'Europe/Moscow')::date
            LEFT JOIN (
                SELECT account_id, min(observed_at) AS first_observation FROM wealth_broker_daily
                WHERE user_id=%s AND lower(currency)='rub' GROUP BY account_id
            ) tracked ON tracked.account_id=m.account_id
            WHERE m.user_id=%s
              AND (a.cash_history_complete OR m.occurred_at>=coalesce(a.cash_history_before,tracked.first_observation)) AND m.occurred_at<=now()
            ORDER BY m.occurred_at,m.operation_id""", (sorted(BUDGET_CASH_TYPES),owner,owner))
        for row in flows:
            source = by_id.get(row.pop("id"))
            if source is not None:
                kind = ROI_FLOW_KINDS.get(row["operation_type"], "cash")
                row.update(row.pop("execution") or {})
                source["last_operation_at"] = row["at"]
                if kind == "cash_transfer" and row["amount"]:
                    kind = "deposit" if row["amount"] > 0 else "withdrawal"
                row["kind"] = kind
                source["roi_flows"].append(row)
        # Keep the legacy funding fields separate from receipts and deductions.
        funding_types = {kind: flow for kind, flow in ROI_FLOW_KINDS.items() if flow in ("deposit", "withdrawal")}
        cash = cur.execute("""SELECT 'broker:'||m.account_id AS id,
                to_char(m.occurred_at AT TIME ZONE 'Europe/Moscow','YYYY-MM') AS month,
                m.operation_type, m.amount >= 0 AS incoming,
                CASE WHEN count(*)=count(amount_rub) THEN sum(abs(amount_rub)) END AS total
            FROM (SELECT m.*, CASE WHEN lower(m.currency)='rub' THEN m.amount
                      ELSE m.amount*(fx.rates->>upper(m.currency))::numeric END AS amount_rub
                  FROM tinvest_movements m LEFT JOIN wealth_historical_fx fx
                    ON fx.requested_day=(m.occurred_at AT TIME ZONE 'Europe/Moscow')::date
                  WHERE m.user_id=%s AND m.occurred_at<=now() AND m.operation_type=ANY(%s)) m
            GROUP BY id,month,m.operation_type,incoming""", (owner, sorted(BUDGET_CASH_TYPES | funding_types.keys())))
        for row in cash:
            source = by_id.get(row["id"])
            if source is None:
                continue
            month = source.setdefault("budget_cash", {}).setdefault(row["month"], {})
            funding = funding_types.get(row["operation_type"])
            if funding:
                keys = [funding]
            elif row["incoming"] is None:
                keys = ["income", "expense"]
            else:
                keys = ["income" if row["incoming"] else "expense"]
            for key in keys:
                previous = month.get(key, 0)
                month[key] = previous + row["total"] if previous is not None and row["total"] is not None else None
        payouts = cur.execute("""SELECT 'broker:'||account_id AS id,
              to_char(occurred_at AT TIME ZONE 'Europe/Moscow','YYYY-MM') AS month,
              instrument_key,ticker,lower(currency) AS currency,amount,
              (occurred_at AT TIME ZONE 'Europe/Moscow')::date AS day,operation_type AS kind
            FROM tinvest_movements WHERE user_id=%s AND operation_type=ANY(%s)
            AND occurred_at<=now() ORDER BY occurred_at,operation_id""",(owner,list(PAYOUT_TYPES)))
        for row in payouts:
            source = by_id.get(row.pop("id"))
            if source is not None:
                source["payouts"].append(row)
        trades = cur.execute("""SELECT 'broker:'||account_id AS id,
              to_char(occurred_at AT TIME ZONE 'Europe/Moscow','YYYY-MM') AS month,
              instrument_key,ticker,lower(currency) AS currency,
              sum(greatest(-amount,0)) AS purchases,sum(greatest(amount,0)) AS proceeds
            FROM tinvest_movements WHERE user_id=%s AND operation_type=ANY(%s)
            GROUP BY account_id,month,instrument_key,ticker,lower(currency)""",
            (owner,["OPERATION_TYPE_BUY","OPERATION_TYPE_BUY_CARD","OPERATION_TYPE_SELL",
                    "OPERATION_TYPE_BUY_MARGIN","OPERATION_TYPE_SELL_MARGIN"]))
        for row in trades:
            source = by_id.get(row.pop("id"))
            if source is not None:
                source["trades"].append(row)
        # A selected reporting currency applies on each boundary and flow date.
        # Returning the owner's dated rates keeps this read independent of network I/O.
        rate_rows = cur.execute("""WITH days(account_id,day) AS (
                SELECT account_id, day FROM wealth_broker_daily WHERE user_id=%s
                UNION SELECT account_id, (occurred_at AT TIME ZONE 'Europe/Moscow')::date
                FROM tinvest_movements WHERE user_id=%s AND occurred_at<=now()
            ) SELECT 'broker:'||account_id AS id,day,rates FROM days
            JOIN wealth_historical_fx ON requested_day=day""", (owner,owner))
        for rate in rate_rows:
            source = by_id.get(rate["id"])
            if source is not None:
                source.setdefault("fx_by_day", {})[rate["day"].isoformat()] = rate["rates"]
        accepted=cur.execute("""SELECT source_id FROM wealth_source_links WHERE user_id=%s
            AND starts_with(source_id,'template:') AND asset_id='@separate'""",(owner,)).fetchall()
    result = {"items":items,"confirmed_categories":[r["source_id"][9:] for r in accepted]}
    return (version, result) if with_revision else result


class AssetLink(BaseModel):
    source_id: str = Field(min_length=1, max_length=160)
    asset_id: str = Field(max_length=160)


@router.put("/balance-link")
def link_balance(link: AssetLink):
    from psycopg.errors import UniqueViolation
    owner = get_or_create_default_user_id()
    try:
        with db_connection() as conn:
            if link.asset_id:
                conn.execute("""INSERT INTO wealth_source_links VALUES(%s,%s,%s)
                    ON CONFLICT(user_id,source_id) DO UPDATE SET asset_id=excluded.asset_id""",
                    (owner,link.source_id,link.asset_id))
            else:
                conn.execute("DELETE FROM wealth_source_links WHERE user_id=%s AND source_id=%s", (owner,link.source_id))
    except UniqueViolation:
        raise HTTPException(409,"Эта позиция уже связана с другим счётом.") from None
    return {"ok":True}


class GoalLink(BaseModel):
    purpose: Literal["mortgage", "car"]
    source_id: str = Field(max_length=160)


@router.put("/goal-link")
def link_goal(link: GoalLink):
    from psycopg.errors import UniqueViolation
    owner = get_or_create_default_user_id()
    try:
        with db_connection() as conn:
            if not link.source_id:
                conn.execute("DELETE FROM wealth_broker_goals WHERE user_id=%s AND purpose=%s",(owner,link.purpose))
            else:
                result=conn.execute("""INSERT INTO wealth_broker_goals(user_id,purpose,account_id)
                    SELECT user_id,%s,account_id FROM tinvest_accounts WHERE user_id=%s AND active
                    AND 'broker:'||account_id=%s AND lower(currency)='rub'
                    ON CONFLICT(user_id,purpose) DO UPDATE SET account_id=excluded.account_id
                    RETURNING purpose""",(link.purpose,owner,link.source_id)).fetchone()
                if not result:
                    raise HTTPException(422,"Счёт недоступен")
    except UniqueViolation:
        raise HTTPException(409,"Этот счёт уже выбран для другой цели") from None
    return {"ok":True}
