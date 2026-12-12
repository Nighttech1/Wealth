"""Own RUB from a single broker observation. No totals, FX conversions or buying power."""
from decimal import Decimal, InvalidOperation, ROUND_CEILING, ROUND_DOWN, localcontext

POSITIONS = "broker_positions"
WITHDRAW = "broker_withdraw_limits"
ZERO = Decimal(0)


def is_iis(account_type):
    return account_type == "ACCOUNT_TYPE_TINKOFF_IIS"


def position_cash(amount, gross, blocked):
    """Reconcile the two possible representations of a cash block against the currency units."""
    if blocked < 0:
        return None
    if not blocked or amount <= 0:
        return amount
    if gross is None:
        return None
    if amount == gross:
        return max(ZERO, gross - blocked)
    if amount + blocked == gross:
        return amount
    return None


def _value(row):
    if not isinstance(row, dict) or not ("units" in row or "nano" in row):
        raise ValueError("missing quotation")
    units = Decimal(str(row.get("units", 0)))
    nano = Decimal(str(row.get("nano", 0)))
    if (not units.is_finite() or not nano.is_finite() or units != units.to_integral_value()
            or nano != nano.to_integral_value() or abs(nano) >= 10**9
            or not -(2**63) <= units < 2**63 or units * nano < 0):
        raise ValueError("invalid quotation")
    return units + nano.scaleb(-9)


def _rub(rows, default=None):
    if not isinstance(rows, list):
        raise ValueError("invalid currencies")
    rubles = [r for r in rows if str(r.get("currency")).upper() == "RUB"]
    if len(rubles) > 1:
        raise ValueError("duplicate RUB rows")
    return _value(rubles[0]) if rubles else default


def _gross(portfolio, catalog):
    amounts = []
    for row in portfolio.get("positions", []):
        if row.get("instrumentType") != "currency":
            continue
        key = row.get("instrumentUid") or row.get("figi")
        # currentPrice.currency describes the quote, e.g. dollars quoted in RUB.
        unit = catalog.get(key, {}).get("denomination") or row.get("denomination") or row.get("ticker")
        if str(unit).upper() == "RUB":
            amounts.append(_value(row.get("quantity")))
    if len(amounts) > 1:
        raise ValueError("ambiguous RUB units")
    return amounts[0] if amounts else None


def _kopecks(value, rounding=ROUND_DOWN):
    return int((value * 100).to_integral_value(rounding=rounding))


def _metric(source, status, reason, value=None):
    return {"kopecks": _kopecks(value) if value is not None else None,
            "source": source, "status": status, "reason": reason}


def _buy(positions, portfolio, withdraw, catalog, result):
    if positions.get("limitsLoadingInProgress"):
        return _metric(POSITIONS, "loading", "Брокер ещё загружает лимиты. Повтори синхронизацию.")
    money = positions.get("money", [])
    amount = _rub(money)
    if amount is None:
        return _metric(POSITIONS, "unknown", "В GetPositions отсутствует строка RUB.")
    blocked = _rub(positions.get("blocked", []), ZERO)
    gross = _gross(portfolio, catalog)
    if gross is not None and not blocked and gross != amount:
        return _metric(POSITIONS, "unknown", "Остатки RUB в портфеле и лимитах расходятся. Обнови данные.")
    free = position_cash(amount, gross, blocked)
    if free is None:
        return _metric(POSITIONS, "unknown", "Нельзя подтвердить, учтена ли блокировка в остатке RUB.")
    if blocked:
        result["adjustments"].append({"kind": "broker_block", "kopecks": _kopecks(blocked),
                                      "already_in_buy": amount == free})
    result["debt_kopecks"] = _kopecks(max(ZERO, -free), ROUND_CEILING)
    if free <= 0:
        reason = "Отрицательный остаток RUB." if free < 0 else "Нет свободных собственных рублей."
        return _metric(POSITIONS, "ok", reason, ZERO)

    # Receipts from a short sale are not evidence of an unencumbered own balance.
    if any(_value(row) < 0 for row in money) or any(
            _value(row["quantity"]) < 0 for row in portfolio.get("positions", [])
            if row.get("quantity") and row.get("instrumentType") != "currency"):
        return _metric(POSITIONS, "unknown", "Есть непокрытая позиция. Собственные рубли не подтверждены.")
    derivatives = positions.get("futures") or positions.get("options") or any(
        row.get("instrumentType") in {"future", "futures", "option"} for row in portfolio.get("positions", []))
    if withdraw is None and derivatives:
        return _metric(POSITIONS, "unknown", "Нет данных о гарантийном обеспечении срочных позиций.")
    # GetPositions omits futures collateral. Only the RUB part is relevant.
    guarantee = _rub((withdraw or {}).get("blockedGuarantee", []), ZERO)
    if guarantee < 0:
        raise ValueError("negative guarantee")
    if guarantee:
        result["adjustments"].append({"kind": "blocked_guarantee", "kopecks": _kopecks(guarantee),
                                      "already_in_buy": False})
        free = max(ZERO, free - guarantee)
    reason = "Весь рублёвый остаток занят обеспечением." if not free else None
    return _metric(POSITIONS, "ok", reason, free)


def _withdraw(positions, withdraw, account_type, result):
    if is_iis(account_type):
        return _metric("broker_account_type", "restricted",
                       "Для обычного вывода с ИИС требуется закрыть счёт.", ZERO)
    if withdraw is None:
        return _metric(WITHDRAW, "error", "Брокер не вернул лимит вывода. Повтори синхронизацию.")
    if account_type != "ACCOUNT_TYPE_TINKOFF":
        return _metric(WITHDRAW, "unknown", "Тип счёта не подтверждает возможность обычного вывода.")
    limit = _rub(withdraw.get("money", []))
    if limit is None:
        return _metric(WITHDRAW, "unknown", "В GetWithdrawLimits отсутствует строка RUB.")
    if limit <= 0:
        return _metric(WITHDRAW, "ok", "Брокер не разрешает вывод собственных рублей сейчас.", ZERO)
    available = result["buy"]["kopecks"]
    if available is None:
        return _metric(WITHDRAW, "unknown", "Нет подтверждённого остатка RUB для исключения маржинального вывода.")
    # The broker can permit a margin withdrawal. Cap its limit at own cash, never
    # charging an order, collateral or unsettled proceeds a second time.
    cap = Decimal(available).scaleb(-2)
    blocked = _rub(withdraw.get("blocked", []), ZERO)
    if blocked < 0:
        raise ValueError("negative withdrawal block")
    if blocked:
        # A withdrawal-only hold can exceed the order block. Only make an
        # adjustment when its gross/net representation can be reconciled.
        order_block = _rub(positions.get("blocked", []), ZERO)
        extra = max(ZERO, blocked - order_block)
        resolved = position_cash(limit, cap, extra)
        if resolved is None:
            return _metric(WITHDRAW, "unknown", "Блокировки вывода и покупок расходятся. Обнови лимиты.")
        result["adjustments"].append({"kind": "withdraw_block", "kopecks": _kopecks(blocked),
                                      "already_in_withdraw": limit == resolved})
        limit = resolved
    if limit < cap:
        result["adjustments"].append({"kind": "withdraw_limit_gap", "kopecks": _kopecks(cap - limit),
                                      "already_in_withdraw": True})
        reason = "Брокер установил отдельный лимит вывода. Причина разницы не раскрыта."
    elif limit > cap:
        reason = "Лимит ограничен собственными свободными рублями."
    else:
        reason = None
    return _metric(WITHDRAW, "ok", reason, min(cap, limit))


def build_cash(positions, portfolio, withdraw, account_type, catalog=None):
    result = {"currency": "RUB", "withdraw_tax_status": "not_confirmed",
              "debt_kopecks": None, "adjustments": []}
    with localcontext() as context:
        context.prec = 38
        try:
            result["buy"] = _buy(positions, portfolio, withdraw, catalog or {}, result)
        except (ValueError, AttributeError, TypeError, InvalidOperation):
            result["buy"] = _metric(POSITIONS, "unknown", "Брокер передал несогласованные данные по остаткам.")
        try:
            result["withdraw"] = _withdraw(positions, withdraw, account_type, result)
        except (ValueError, AttributeError, TypeError, InvalidOperation):
            result["withdraw"] = _metric(WITHDRAW, "unknown", "Брокер передал некорректный лимит вывода.")
    return result
