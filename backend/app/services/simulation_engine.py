"""Rolling Forecast: факт (прошлое) + база (будущее) + overlay rules_payload."""

from __future__ import annotations

from calendar import monthrange
from datetime import date, datetime
from typing import Any

from app.scenario_models import ScenarioRule, ScenarioRulesDocument


def _month_start(d: date) -> date:
    return d.replace(day=1)


def _add_months(d: date, months: int) -> date:
    y = d.year + (d.month - 1 + months) // 12
    m = (d.month - 1 + months) % 12 + 1
    return date(y, m, 1)


def normalize_rules_payload(raw: Any) -> list[ScenarioRule]:
    if raw is None:
        return []
    if isinstance(raw, list):
        doc = ScenarioRulesDocument(rules=raw)
        return doc.all_rules()
    if isinstance(raw, dict):
        doc = ScenarioRulesDocument.model_validate(raw)
        return doc.all_rules()
    return []


def _parse_rule_date(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, date):
        return value
    if isinstance(value, datetime):
        return value.date()
    text = str(value)[:10]
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def rule_applies_on(rule: ScenarioRule, point_month: date, today: date) -> bool:
    """Overlay только для будущих месяцев (>= текущий месяц)."""
    current_month = _month_start(today)
    if point_month < current_month:
        return False
    start = rule.start_date
    if start is not None and point_month < _month_start(start):
        return False
    end = rule.end_date
    if end is not None and point_month > _month_start(end):
        return False
    return True


def apply_rule_to_value(value: float, rule: ScenarioRule) -> float:
    return value * rule.multiplier + rule.add


def apply_rules_to_value(
    value: float,
    target: str,
    rules: list[ScenarioRule],
    *,
    point_month: date | None = None,
    today: date | None = None,
) -> float:
    today = today or date.today()
    result = value
    for rule in rules:
        if rule.target != target:
            continue
        if point_month is not None and not rule_applies_on(rule, point_month, today):
            continue
        result = apply_rule_to_value(result, rule)
    return result


def apply_rules_to_metrics(
    metrics: dict[str, float],
    rules: list[ScenarioRule],
    *,
    point_month: date | None = None,
    today: date | None = None,
) -> dict[str, float]:
    today = today or date.today()
    out = dict(metrics)
    mapping = {
        "expenses": "expense",
        "expense": "expense",
        "income": "income",
        "assets": "assets",
        "investments": "investments",
        "net_worth": "net_worth",
    }
    for rule in rules:
        key = mapping.get(rule.target)
        if key is None or key not in out:
            continue
        if point_month is not None and not rule_applies_on(rule, point_month, today):
            continue
        out[key] = apply_rule_to_value(out[key], rule)
    return out


def build_monthly_cashflow(
    monthly_facts: dict[str, tuple[float, float]],
    baseline_income: float,
    baseline_expense: float,
    rules: list[ScenarioRule],
    *,
    months_back: int = 6,
    months_forward: int = 12,
    today: date | None = None,
) -> list[dict[str, Any]]:
    """Склеивает факт из БД и прогноз с overlay на будущее."""
    today = today or date.today()
    current = _month_start(today)
    start = _add_months(current, -months_back)
    points: list[dict[str, Any]] = []
    month = start
    end = _add_months(current, months_forward)

    while month <= end:
        period = month.strftime("%Y-%m")
        is_fact = month < current
        if is_fact:
            inc, exp = monthly_facts.get(period, (0.0, 0.0))
        else:
            inc, exp = baseline_income, baseline_expense
            inc = apply_rules_to_value(inc, "income", rules, point_month=month, today=today)
            exp = apply_rules_to_value(exp, "expenses", rules, point_month=month, today=today)
        points.append(
            {
                "period": period,
                "income": round(inc, 2),
                "expense": round(exp, 2),
                "is_fact": is_fact,
            }
        )
        month = _add_months(month, 1)
    return points


def project_capital(
    net_worth: float,
    monthly_income: float,
    monthly_expense: float,
    rules: list[ScenarioRule],
    *,
    years: int,
    today: date | None = None,
) -> tuple[float, float, float]:
    """Простая проекция: капитал + накопление чистого потока с overlay по месяцам."""
    today = today or date.today()
    capital = net_worth
    start_month = _month_start(today)
    months = years * 12
    total_net_flow = 0.0

    for i in range(months):
        month = _add_months(start_month, i)
        inc = apply_rules_to_value(monthly_income, "income", rules, point_month=month, today=today)
        exp = apply_rules_to_value(monthly_expense, "expenses", rules, point_month=month, today=today)
        net = inc - exp
        total_net_flow += net
        capital += net
        capital = apply_rules_to_value(capital, "assets", rules, point_month=month, today=today)
        capital = apply_rules_to_value(capital, "net_worth", rules, point_month=month, today=today)

    avg_net = total_net_flow / months if months else 0.0
    roi = ((capital - net_worth) / net_worth * 100.0) if net_worth > 0 else 0.0
    return round(capital, 2), round(roi, 2), round(avg_net, 2)


def split_30d_with_overlay(
    income_30d: float,
    expense_30d: float,
    rules: list[ScenarioRule],
    *,
    today: date | None = None,
) -> tuple[float, float]:
    """Для окна 30 дней: прошлые дни — факт, будущие — overlay на базовую дневную ставку."""
    today = today or date.today()
    if not rules:
        return income_30d, expense_30d

    days_in_month = monthrange(today.year, today.month)[1]
    day_of_month = today.day
    past_ratio = (day_of_month - 1) / 30.0 if day_of_month > 1 else 0.0
    past_ratio = min(max(past_ratio, 0.0), 1.0)
    future_ratio = 1.0 - past_ratio

    month = _month_start(today)
    adj_inc = income_30d * past_ratio + apply_rules_to_value(
        income_30d * future_ratio, "income", rules, point_month=month, today=today
    )
    adj_exp = expense_30d * past_ratio + apply_rules_to_value(
        expense_30d * future_ratio, "expenses", rules, point_month=month, today=today
    )
    return round(adj_inc, 2), round(adj_exp, 2)
