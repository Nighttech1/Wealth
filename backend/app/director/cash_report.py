"""Read-only report for the owner's restricted Work session."""
from datetime import datetime
from decimal import Decimal

from .free_rubles import is_iis
from .statement import MOSCOW

ACCOUNT_FIELDS = ("id", "name", "origin", "account_type", "purpose", "amount",
                  "observed_at", "positions", "cash_availability")
STATUS = {"unknown": "не подтверждено", "loading": "брокер загружает лимиты",
          "stale": "данные устарели", "error": "ошибка обновления", "restricted": "ограничено"}


def _money(kopecks):
    if kopecks is None:
        return "нет данных"
    amount = Decimal(kopecks) / 100
    return f"{amount:,.2f}".replace(",", " ").replace(".", ",") + " ₽"


def _time(at):
    if not at:
        return "время неизвестно"
    if isinstance(at, str):
        at = datetime.fromisoformat(at.replace("Z", "+00:00"))
    return at.astimezone(MOSCOW).strftime("%d.%m.%Y %H:%M:%S МСК")


def _metric(metric):
    value = _money(metric.get("kopecks"))
    reason = metric.get("reason") or STATUS.get(metric.get("status"))
    if reason:
        value += f" · {reason}"
    previous = metric.get("last_success")
    if metric.get("kopecks") is None and previous:
        value += f" (ранее {_money(previous.get('kopecks'))} на {_time(previous.get('observed_at'))})"
    return value


def _total(brokers, *, withdrawal):
    """A missing limit is a gap, never a zero. Only combine a single broker read."""
    accounts = [item for item in brokers if not withdrawal or not is_iis(item["account_type"])]
    revisions = set()
    amounts = []
    missing = []
    for item in accounts:
        cash = item["cash_availability"]
        metric = cash["withdraw" if withdrawal else "buy"]
        amount = metric["kopecks"] if withdrawal else cash.get("for_new_plan_kopecks")
        if metric["status"] != "ok" or amount is None or not cash.get("revision"):
            missing.append(item["name"])
            continue
        revisions.add(cash["revision"])
        amounts.append(amount)
    mixed = len(revisions) > 1
    return {
        "kopecks": sum(amounts) if amounts and not mixed else None,
        "revision": next(iter(revisions)) if len(revisions) == 1 else None,
        "mixed_revisions": mixed, "covered": len(amounts), "eligible": len(accounts), "missing": missing,
    }


def _summary(label, total):
    value = "разные ревизии, суммы показаны отдельно" if total["mixed_revisions"] else _money(total["kopecks"])
    result = f"{label} · {value} · подтверждено {total['covered']} из {total['eligible']}"
    if total["missing"]:
        result += " · пропуски — " + ", ".join(total["missing"])
    return result


def cash_report(sources):
    items = [{key: source.get(key) for key in ACCOUNT_FIELDS}
             for source in sources if source.get("asset_id") != "@skip"]
    brokers = [item for item in items if item["origin"] == "broker"]
    banks = [item for item in items if item["origin"] != "broker"]
    totals = {"for_new_plan": _total(brokers, withdrawal=False),
              "withdraw": _total(brokers, withdrawal=True)}
    lines = ["Свободные рубли по брокерским счетам",
             _summary("Для нового плана", totals["for_new_plan"]),
             _summary("Вывод без ИИС", totals["withdraw"])]
    # This is a monthly plan for the owner, repeated on each broker row.
    unassigned = items[0]["cash_availability"].get("unassigned_plan_kopecks") if items else None
    if unassigned:
        lines.append(f"Покупки без привязки · {_money(unassigned)}. Перед рекомендацией сверь счета плана. "
                     "Эта сумма не распределена по целям.")
    for item in brokers:
        cash = item["cash_availability"]
        goal = cash.get("purpose_label") or "Не распределено"
        label = goal if goal == item["name"] else f"{goal} · {item['name']}"
        revision = str(cash.get("revision") or "")[:8]
        stamp = _time(cash.get("observed_at"))
        if revision:
            stamp += f" · снимок {revision}"
        lines.extend(["", f"{label} · {stamp}",
                      "Покупки · " + _metric(cash["buy"]),
                      "Обычный вывод · " + _metric(cash["withdraw"]),
                      f"Резерв Wealth · {_money(cash.get('plan_reserved_kopecks'))}",
                      f"Для нового плана · {_money(cash.get('for_new_plan_kopecks'))}"])
        if cash.get("debt_kopecks"):
            lines.append("Долг · " + _money(cash["debt_kopecks"]))
        if cash.get("last_attempt_at") and cash["last_attempt_at"] != cash.get("observed_at"):
            lines.append("Последнее обновление запрошено " + _time(cash["last_attempt_at"]))
    if any(item["cash_availability"].get("withdraw_tax_status") == "not_confirmed"
           and not is_iis(item["account_type"]) for item in brokers):
        lines.append("\nСумма зачисления после удержания налога не подтверждена.")
    if banks:
        lines.append("\nБанковские остатки отдельно от брокерских лимитов")
        for item in banks:
            cash = item["cash_availability"]
            status = STATUS.get(cash.get("bank_status"), "")
            lines.append(" · ".join(filter(None, [
                cash.get("purpose_label") or "Не распределено", item["name"],
                _money(cash.get("bank_balance_kopecks")), status, _time(cash.get("observed_at"))
            ])))
    if not items:
        lines.append("Нет подключённых счетов для расчёта.")
    return {"reply": "\n".join(lines), "items": items, "totals": totals, "unassigned_plan_kopecks": unassigned}
