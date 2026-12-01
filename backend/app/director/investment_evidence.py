"""Owner's read-only evidence report for investigating annual-return coverage."""
from collections import Counter, defaultdict
from decimal import Decimal, ROUND_HALF_UP, localcontext

from app.director.statement import MOSCOW


def relative_series(p, qty, flows, currency_flows, rates, calendar, terms, observed):
    """A scale-free series reproduces XIRR without returning balances or trade amounts."""
    def fx(currency):
        return Decimal(str(rates[(currency or "").upper()]))
    def rub(f):
        if f.get("amount_rub") is not None:
            return Decimal(f["amount_rub"])
        if f.get("currency") == "rub" and f.get("amount") is not None:
            return Decimal(f["amount"])
        raise ValueError("unpriced flow")

    days = defaultdict(Decimal)
    with localcontext() as ctx:
        ctx.prec = 40
        try:
            if p["kind"] == "available_cash" and rates.get(p["instrument"]):
                value = qty * fx(p["instrument"])
            elif p.get("valueRub") is not None:
                value = Decimal(p["valueRub"])
            else:
                value = qty * (Decimal(p["price"]) + Decimal(p.get("accrued") or 0)) * fx(p["currency"])
            value = value.quantize(Decimal(".01"), rounding=ROUND_HALF_UP)
            if value <= 0:
                return None
            for f in flows:
                n = rub(f)
                if f["kind"] == "buy":
                    n = -abs(n)
                elif f["kind"] == "sell":
                    n = abs(n)
                days[f["at"].astimezone(MOSCOW).date().isoformat()] += n
            for f, quantity in currency_flows:
                n = abs(rub(f))
                days[f["at"].astimezone(MOSCOW).date().isoformat()] += -n if quantity > 0 else n
            today = observed.date().isoformat()
            horizon = today[:4] + "-12-31"
            for payment in calendar.get("payments", []):
                if today < payment["day"] <= horizon:
                    for ccy, amount in payment["amounts"].items():
                        days[payment["day"]] += qty * Decimal(amount) * fx(ccy)
            meta = p.get("bondProjection") or {}
            schedule = meta.get("yearEnd")
            if schedule is not None:
                if not schedule.get("coupons") or schedule.get("principal") is None or schedule["through"] != horizon:
                    return None
                returned = Decimal(0)
                rate = fx(meta["currency"])
                for payment in schedule["principal"]:
                    if not today < payment["day"] <= horizon:
                        return None
                    n = Decimal(payment["amount"])
                    returned += n
                    days[payment["day"]] += qty * n * rate
                remaining = 1 - returned / Decimal(meta["nominal"])
                if remaining < 0:
                    return None
                accrued = schedule["coupons"]["accruedAtEnd"]
                days[horizon] += (qty * rate * (Decimal(p["price"]) * remaining + Decimal(accrued))
                                  if remaining and accrued is not None else value * remaining)
            elif terms and terms["maturity"] <= horizon:
                final = terms["payments"][-1]
                if final["day"] != terms["maturity"] or Decimal(final["amount"]) <= 0:
                    return None
                days[final["day"]] += qty * Decimal(final["amount"]) * fx(terms["currency"])
            else:
                days[horizon] += value
            return [[d, float(n / value)] for d, n in sorted(days.items()) if n]
        except (KeyError, IndexError, ValueError, TypeError, ArithmeticError):
            return None


def report(accounts, rates):
    rows = []
    for account in accounts:
        if account["origin"] != "broker" or account.get("asset_id") == "@skip":
            continue
        snapshot = account["observed_at"]
        positions = account.get("positions") or []
        universe = {p.get(k) for p in positions for k in ("uid", "figi", "instrument") if p.get(k)}
        symbols = Counter(p.get("ticker") or p.get("instrument") for p in positions)
        instruments = Counter(p.get("instrument") for p in positions)
        history = [f for f in account.get("roi_flows", []) if f["at"] <= snapshot]
        for p in positions:
            kind = p["kind"]
            qty = Decimal(p["quantity"])
            unit = p.get("instrument")
            if not qty or kind == "currency" or kind == "available_cash" and (unit == "RUB" or qty < 0):
                continue
            ticker = p.get("ticker") or unit
            ids = {p.get("uid"), p.get("figi")}
            if instruments[unit] == 1:
                ids.add(unit)
            ids.discard(None)
            matches = [f for f in history if f.get("instrument_key") in ids or
                       f.get("instrument_key") not in universe and symbols[ticker] == 1 and f.get("ticker") == ticker]
            transfers = [f for f in history if f["kind"] == "transfer" and (f in matches or
                         f.get("instrument_key") not in universe and not f.get("ticker"))]
            calendar = p.get("annualPayouts") or {}
            year = calendar.get("calendarYear") or {}
            bond = p.get("bondProjection") or {}
            terms = bond.get("terms") or {}
            flows = [f for f in matches if f["kind"] in {"buy", "sell", "payout", "fee"}]
            relevant = []
            cash = {}
            if kind == "available_cash":
                def change(f):
                    amount = (f.get("amount") or 0) if (f.get("currency") or "").upper() == unit else 0
                    bought = (f.get("fx_quantity") or 0) if (f.get("fx_unit") or "").upper() == unit else 0
                    return Decimal(amount) + Decimal(bought)
                relevant = [(f, change(f)) for f in history if change(f)]
                cash = {"acquired": any(n > 0 for _, n in relevant),
                        "reconciles": abs(sum(n for _, n in relevant) - qty) <= Decimal("0.000001"),
                        "missing_fx": sum(f.get("amount_rub") is None and f.get("currency") != "rub" for f, _ in relevant)}
            rows.append({
                "account": account["name"], "instrument": ticker, "name": p.get("name"), "kind": kind,
                "as_of": snapshot.astimezone(MOSCOW).isoformat(timespec="minutes"),
                "history_complete": bool(account.get("roi_complete")), "trades": dict(Counter(f["kind"] for f in flows)),
                "transfer": len(transfers), "cash": cash,
                "price_positive": p.get("price") is not None and Decimal(p["price"]) > 0,
                "rub_value_positive": p.get("valueRub") is not None and Decimal(p["valueRub"]) > 0,
                "currency": p.get("currency"), "missing_flow_fx": sum(f.get("amount_rub") is None and f.get("currency") != "rub" for f in flows),
                "calendar_as_of": calendar.get("asOf"), "calendar_complete": year.get("complete"),
                "remaining_payments": [(e["day"], all(Decimal(v)>0 for v in e["amounts"].values())) for e in year.get("payments", [])],
                "bond_reason": bond.get("reason"), "maturity": bond.get("maturity"), "bond_horizon": terms.get("horizon"),
                "year_end_principal": (bond.get("yearEnd") or {}).get("principal") is not None,
                "year_end_coupons": (bond.get("yearEnd") or {}).get("coupons") is not None,
                "fund_policy": calendar.get("policy"), "offer": bond.get("offer"), "terms": bool(terms),
                "relative_flows": relative_series(p, qty, [] if cash else flows, relevant, rates, year, terms, snapshot.astimezone(MOSCOW)),
                "first_buy": min((f["at"].astimezone(MOSCOW).date().isoformat() for f in flows if f["kind"] == "buy"), default=None),
                "first_payout": min((f["at"].astimezone(MOSCOW).date().isoformat() for f in flows if f["kind"] == "payout"), default=None),
            })
    return rows


def bond_period_evidence(accounts, symbols):
    """Return the observed marks and dated journal entries for the requested bonds."""
    rows = []
    for account in accounts:
        if account["origin"] != "broker" or account.get("asset_id") == "@skip":
            continue
        observed = account["observed_at"].astimezone(MOSCOW)
        year = observed.year
        for position in account.get("positions") or []:
            label = position.get("ticker") or position.get("instrument")
            if position["kind"] != "bond" or label not in symbols:
                continue
            keys = {position[k] for k in ("uid", "figi", "instrument") if position.get(k)}
            entries = []
            for flow in account.get("roi_flows", []):
                at = flow["at"].astimezone(MOSCOW)
                if at > observed or not (flow.get("instrument_key") in keys or
                                         not flow.get("instrument_key") and flow.get("ticker") == label):
                    continue
                entries.append({k:flow.get(k) for k in ("kind", "operation_type", "amount_rub", "currency", "amount", "quantity")} |
                               {"day":at.date().isoformat()})
            def mark(raw):
                return {k:raw.get(k) for k in ("price", "accrued", "quantity", "currency")}
            opening = (account.get("month_ends") or {}).get(f"{year-1}-12", {})
            old = next((p for p in opening.get("positions") or [] if keys.intersection(
                p.get(k) for k in ("uid", "figi", "instrument"))), None)
            projection = position.get("bondProjection") or {}
            rows.append({"account":account["name"], "ticker":label, "date":observed.date().isoformat(),
                         "history_complete":account.get("roi_complete"), "opening_at":opening.get("observed_at"),
                         "opening":mark(old) if old else None, "closing":mark(position),
                         "nominal":projection.get("nominal"), "maturity":projection.get("maturity"),
                         "offer":projection.get("offer"), "yield_reason":projection.get("reason"),
                         "next_payments":(position.get("annualPayouts") or {}).get("calendarYear",{}).get("payments",[]),
                         "entries":entries})
    return rows
