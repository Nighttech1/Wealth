"""Evidence attached to a confirmed trade or a broker valuation."""
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation

from zoneinfo import ZoneInfo

MOSCOW = ZoneInfo("Europe/Moscow")
SECURITY_TRANSFERS = {"OPERATION_TYPE_INPUT_SECURITIES", "OPERATION_TYPE_OUTPUT_SECURITIES"}


def execution_details(item, catalog, money):
    instrument = item.get("instrumentUid") or item.get("figi")
    kind = (item.get("instrumentType") or item.get("instrumentKind", "").removeprefix("INSTRUMENT_TYPE_")).lower()
    quantity = item.get("quantityDone")
    if quantity in (None, "", 0, "0") and item.get("quantity") is not None:
        quantity = max(0, int(item["quantity"]) - int(item.get("quantityRest") or 0))
    result = {}
    if item.get("parentOperationId"):
        result["parent_operation_id"] = item["parentOperationId"]
    if kind:
        result["instrument_kind"] = kind
    if quantity is not None and int(quantity) > 0:
        result["quantity"] = str(quantity)
    name = catalog.get(instrument, {}).get("name")
    if name:
        result["instrument_name"] = name
    # An average across a sequence of fills is not a valuation at a flow boundary.
    fills = (item.get("tradesInfo") or {}).get("trades") or []
    price = item.get("price") or {}
    if (kind in {"share", "etf"} and item.get("type") in {"OPERATION_TYPE_BUY", "OPERATION_TYPE_SELL",
            "OPERATION_TYPE_BUY_CARD", "OPERATION_TYPE_BUY_MARGIN", "OPERATION_TYPE_SELL_MARGIN"}
            and price.get("currency") and "quantity" in result):
        fill = fills[0] if len(fills) == 1 else None
        if fill and str(fill.get("quantity")) == result["quantity"] and fill.get("price"):
            value = money(fill["price"])
        elif not fills and result["quantity"] == "1":
            value = money(price)
        else:
            value = None
        if value is not None and value > 0:
            result.update(execution_price=str(value), execution_currency=price["currency"].lower())
    # The cash payment of a book transfer commonly equals zero. Only an
    # identifiable execution price can give the transferred units a value.
    if (item.get("type") in SECURITY_TRANSFERS and kind in {"share", "etf"}
            and "quantity" in result and price.get("currency") and money(price) > 0):
        result.update(transfer_value=str(Decimal(result["quantity"]) * money(price)),
                      transfer_currency=price["currency"].lower())
    return result


def attach_quote_dates(positions, end, quote_cache, session_cache, call, money):
    """Only date an observed price when the broker's timestamped quote agrees."""
    ids = {p["uid"] for p in positions if p.get("uid") and p.get("kind") in {"share", "bond", "etf"}}
    missing = ids - quote_cache.keys()
    if missing:
        quote_cache.update(dict.fromkeys(missing))
        rows = call("MarketDataService/GetLastPrices", {"instrumentId": sorted(missing)})
        for row in rows.get("lastPrices", []):
            key = row.get("instrumentUid")
            if key in missing:
                quote_cache[key] = row
    for position in positions:
        quote = quote_cache.get(position.get("uid"))
        if not quote or not quote.get("time") or not quote.get("price") or not position.get("price"):
            continue
        try:
            observed = datetime.fromisoformat(quote["time"].replace("Z", "+00:00"))
            price = money(quote["price"])
            if position["kind"] == "bond":
                terms = position.get("bondProjection") or {}
                if not terms.get("nominal") or terms.get("currency", "").lower() != position.get("currency"):
                    continue
                price = price * Decimal(terms["nominal"]) / 100
            if observed > end or price <= 0 or abs(price - Decimal(position["price"])) > Decimal("0.00000001"):
                continue
        except (ValueError, TypeError, InvalidOperation):
            continue
        position["quoteAt"] = observed.isoformat()
        position["quoteStatus"] = "unknown"
        exchange = position.get("exchange")
        if not exchange:
            continue
        if exchange not in session_cache:
            session_cache[exchange] = None
            schedules = call("InstrumentsService/TradingSchedules", {
                "exchange": exchange, "from": (end - timedelta(days=24)).isoformat(), "to": end.isoformat(),
            })
            finished = []
            for schedule in schedules.get("exchanges", []):
                if schedule.get("exchange") != exchange:
                    continue
                for session in schedule.get("days", []):
                    if session.get("isTradingDay") and session.get("startTime") and session.get("endTime"):
                        closed = datetime.fromisoformat(session["endTime"].replace("Z", "+00:00"))
                        if closed <= end:
                            finished.append(datetime.fromisoformat(session["startTime"].replace("Z", "+00:00")))
            session_cache[exchange] = max(finished, default=None)
        last_session = session_cache[exchange]
        if last_session:
            position["quoteStatus"] = "current" if observed >= last_session else "stale"
