from uuid import UUID

from psycopg.rows import dict_row

from app.db import db_connection
from app.api_models import BudgetOut, MonthlyCashflowPoint
from app.services.scenarios_service import fetch_monthly_transaction_facts, load_rules_for_scenario
from app.services.simulation_engine import build_monthly_cashflow, split_30d_with_overlay


def get_budget_metrics(user_id: UUID) -> dict[str, float | int]:
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT COALESCE(SUM(amount), 0) AS total
                FROM public.transactions
                WHERE user_id = %s AND amount > 0
                  AND occurred_at >= now() - interval '30 days'
                """,
                (user_id,),
            )
            income = float(cur.fetchone()["total"])
            cur.execute(
                """
                SELECT COALESCE(SUM(ABS(amount)), 0) AS total
                FROM public.transactions
                WHERE user_id = %s AND amount < 0
                  AND occurred_at >= now() - interval '30 days'
                """,
                (user_id,),
            )
            expense = float(cur.fetchone()["total"])
            cur.execute(
                """
                SELECT COUNT(*) AS c FROM public.transactions
                WHERE user_id = %s
                  AND occurred_at >= now() - interval '30 days'
                """,
                (user_id,),
            )
            tx_count = int(cur.fetchone()["c"])
    return {
        "income_30d": income,
        "expense_30d": expense,
        "transactions_count": tx_count,
    }


def build_budget_out(user_id: UUID, scenario_id: UUID | None = None) -> BudgetOut:
    metrics = get_budget_metrics(user_id)
    income = float(metrics["income_30d"])
    expense = float(metrics["expense_30d"])
    rules = load_rules_for_scenario(user_id, scenario_id)
    scenario_applied = bool(rules)

    if scenario_applied:
        income, expense = split_30d_with_overlay(income, expense, rules)

    monthly_facts = fetch_monthly_transaction_facts(user_id)
    forecast_raw = build_monthly_cashflow(
        monthly_facts,
        baseline_income=income if income > 0 else float(metrics["income_30d"]),
        baseline_expense=expense if expense > 0 else float(metrics["expense_30d"]),
        rules=rules,
    )

    return BudgetOut(
        income_30d=income,
        expense_30d=expense,
        balance_30d=income - expense,
        transactions_count=int(metrics["transactions_count"]),
        scenario_id=scenario_id,
        scenario_applied=scenario_applied,
        cashflow_forecast=[MonthlyCashflowPoint(**p) for p in forecast_raw],
    )
