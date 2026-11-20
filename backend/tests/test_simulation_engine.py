from datetime import date

from app.scenario_models import ScenarioRule
from app.services.simulation_engine import (
    apply_rules_to_value,
    build_monthly_cashflow,
    project_capital,
    rule_applies_on,
    split_30d_with_overlay,
)


def test_rule_applies_only_to_future_months() -> None:
    today = date(2026, 6, 15)
    rule = ScenarioRule(target="expenses", multiplier=2.0)
    assert rule_applies_on(rule, date(2026, 5, 1), today) is False
    assert rule_applies_on(rule, date(2026, 6, 1), today) is True
    assert rule_applies_on(rule, date(2026, 7, 1), today) is True


def test_apply_multiplier_to_expenses() -> None:
    rules = [ScenarioRule(target="expenses", multiplier=2.0)]
    result = apply_rules_to_value(
        1000.0,
        "expenses",
        rules,
        point_month=date(2026, 7, 1),
        today=date(2026, 6, 10),
    )
    assert result == 2000.0


def test_build_monthly_cashflow_fact_vs_forecast() -> None:
    facts = {"2026-05": (5000.0, 3000.0)}
    rules = [ScenarioRule(target="expenses", multiplier=2.0, start_date=date(2026, 6, 1))]
    points = build_monthly_cashflow(
        facts,
        baseline_income=10000.0,
        baseline_expense=4000.0,
        rules=rules,
        months_back=2,
        months_forward=2,
        today=date(2026, 6, 12),
    )
    may = next(p for p in points if p["period"] == "2026-05")
    jul = next(p for p in points if p["period"] == "2026-07")
    assert may["is_fact"] is True
    assert may["expense"] == 3000.0
    assert jul["is_fact"] is False
    assert jul["expense"] == 8000.0


def test_split_30d_with_overlay_doubles_future_portion() -> None:
    rules = [ScenarioRule(target="expenses", multiplier=2.0)]
    inc, exp = split_30d_with_overlay(10000.0, 3000.0, rules, today=date(2026, 6, 15))
    assert inc >= 10000.0 * 0.4
    assert exp > 3000.0


def test_project_capital_with_expense_shock() -> None:
    base_cap, base_roi, _ = project_capital(1_000_000, 200_000, 100_000, [], years=1)
    shocked_cap, _, _ = project_capital(
        1_000_000,
        200_000,
        100_000,
        [ScenarioRule(target="expenses", multiplier=2.0)],
        years=1,
    )
    assert shocked_cap < base_cap
