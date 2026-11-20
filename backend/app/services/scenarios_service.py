import json
from uuid import UUID

from psycopg.rows import dict_row

from app.db import db_connection
from app.scenario_models import (
    HorizonKpi,
    ScenarioCompareOut,
    ScenarioCompareRow,
    ScenarioCreate,
    ScenarioOut,
    ScenarioUpdate,
)
from app.services.simulation_engine import normalize_rules_payload, project_capital
from app.services.assets_service import build_assets_summary, build_portfolio


def _row_to_out(row: dict) -> ScenarioOut:
    payload = row.get("rules_payload")
    if isinstance(payload, str):
        payload = json.loads(payload)
    if not isinstance(payload, list):
        payload = []
    return ScenarioOut(
        id=row["id"],
        user_id=row["user_id"],
        name=row["name"],
        description=row.get("description"),
        rules_payload=payload,
        is_active=bool(row.get("is_active")),
        created_at=row["created_at"],
    )


def list_scenarios(user_id: UUID) -> list[ScenarioOut]:
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT id, user_id, name, description, rules_payload, is_active, created_at
                FROM public.scenarios
                WHERE user_id = %s
                ORDER BY created_at DESC
                """,
                (user_id,),
            )
            rows = cur.fetchall()
    return [_row_to_out(r) for r in rows]


def get_scenario(user_id: UUID, scenario_id: UUID) -> ScenarioOut | None:
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT id, user_id, name, description, rules_payload, is_active, created_at
                FROM public.scenarios
                WHERE user_id = %s AND id = %s
                """,
                (user_id, scenario_id),
            )
            row = cur.fetchone()
    return _row_to_out(row) if row else None


def _set_active(cur, user_id: UUID, scenario_id: UUID | None) -> None:
    cur.execute(
        "UPDATE public.scenarios SET is_active = false WHERE user_id = %s",
        (user_id,),
    )
    if scenario_id:
        cur.execute(
            """
            UPDATE public.scenarios SET is_active = true
            WHERE user_id = %s AND id = %s
            """,
            (user_id, scenario_id),
        )


def create_scenario(user_id: UUID, body: ScenarioCreate) -> ScenarioOut:
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            if body.is_active:
                _set_active(cur, user_id, None)
            cur.execute(
                """
                INSERT INTO public.scenarios (user_id, name, description, rules_payload, is_active)
                VALUES (%s, %s, %s, %s::jsonb, %s)
                RETURNING id, user_id, name, description, rules_payload, is_active, created_at
                """,
                (
                    user_id,
                    body.name,
                    body.description,
                    json.dumps(body.rules_payload),
                    body.is_active,
                ),
            )
            row = cur.fetchone()
            if body.is_active:
                _set_active(cur, user_id, row["id"])
        conn.commit()
    return _row_to_out(row)


def update_scenario(user_id: UUID, scenario_id: UUID, body: ScenarioUpdate) -> ScenarioOut | None:
    existing = get_scenario(user_id, scenario_id)
    if not existing:
        return None
    name = body.name if body.name is not None else existing.name
    description = body.description if body.description is not None else existing.description
    rules = body.rules_payload if body.rules_payload is not None else existing.rules_payload
    is_active = body.is_active if body.is_active is not None else existing.is_active

    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            if is_active:
                _set_active(cur, user_id, None)
            cur.execute(
                """
                UPDATE public.scenarios
                SET name = %s, description = %s, rules_payload = %s::jsonb, is_active = %s
                WHERE user_id = %s AND id = %s
                RETURNING id, user_id, name, description, rules_payload, is_active, created_at
                """,
                (name, description, json.dumps(rules), is_active, user_id, scenario_id),
            )
            row = cur.fetchone()
            if is_active:
                _set_active(cur, user_id, scenario_id)
        conn.commit()
    return _row_to_out(row) if row else None


def delete_scenario(user_id: UUID, scenario_id: UUID) -> bool:
    with db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM public.scenarios WHERE user_id = %s AND id = %s",
                (user_id, scenario_id),
            )
            deleted = cur.rowcount > 0
        conn.commit()
    return deleted


def load_rules_for_scenario(user_id: UUID, scenario_id: UUID | None):
    if not scenario_id:
        return []
    scenario = get_scenario(user_id, scenario_id)
    if not scenario:
        return []
    return normalize_rules_payload(scenario.rules_payload)


def fetch_monthly_transaction_facts(user_id: UUID) -> dict[str, tuple[float, float]]:
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT to_char(date_trunc('month', occurred_at), 'YYYY-MM') AS period,
                       COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) AS income,
                       COALESCE(SUM(CASE WHEN amount < 0 THEN ABS(amount) ELSE 0 END), 0) AS expense
                FROM public.transactions
                WHERE user_id = %s
                GROUP BY 1
                ORDER BY 1
                """,
                (user_id,),
            )
            rows = cur.fetchall()
    return {r["period"]: (float(r["income"]), float(r["expense"])) for r in rows}


def compare_scenarios(user_id: UUID, scenario_ids: list[UUID]) -> ScenarioCompareOut:
    from app.services.budget_scenario import get_budget_metrics

    portfolio = build_portfolio(user_id)
    baseline_net = portfolio.net_worth
    metrics = get_budget_metrics(user_id)
    monthly_income = float(metrics["income_30d"])
    monthly_expense = float(metrics["expense_30d"])

    rows: list[ScenarioCompareRow] = []
    baseline_horizons = []
    for years in (1, 3, 5):
        cap, roi, net = project_capital(
            baseline_net, monthly_income, monthly_expense, [], years=years
        )
        baseline_horizons.append(HorizonKpi(years=years, capital=cap, roi_percent=roi, net_flow_monthly=net))

    rows.append(
        ScenarioCompareRow(
            scenario_id=None,
            name="Базовый",
            is_baseline=True,
            horizons=baseline_horizons,
        )
    )

    for sid in scenario_ids:
        scenario = get_scenario(user_id, sid)
        if not scenario:
            continue
        rules = normalize_rules_payload(scenario.rules_payload)
        horizons = []
        for years in (1, 3, 5):
            cap, roi, net = project_capital(
                baseline_net, monthly_income, monthly_expense, rules, years=years
            )
            horizons.append(
                HorizonKpi(years=years, capital=cap, roi_percent=roi, net_flow_monthly=net)
            )
        rows.append(
            ScenarioCompareRow(
                scenario_id=sid,
                name=scenario.name,
                is_baseline=False,
                horizons=horizons,
            )
        )

    return ScenarioCompareOut(
        currency="RUB",
        baseline_net_worth=baseline_net,
        rows=rows,
    )


def compute_scenario_delta(
    user_id: UUID,
    scenario_id: UUID,
) -> dict[str, float]:
    from app.services.budget_scenario import get_budget_metrics
    from app.services.simulation_engine import split_30d_with_overlay

    base = get_budget_metrics(user_id)
    rules = load_rules_for_scenario(user_id, scenario_id)
    adj_inc, adj_exp = split_30d_with_overlay(base["income_30d"], base["expense_30d"], rules)
    summary = build_assets_summary(user_id)
    from app.services.simulation_engine import apply_rules_to_value
    from datetime import date

    today = date.today()
    month = today.replace(day=1)
    adj_assets = apply_rules_to_value(
        summary.total_value, "assets", rules, point_month=month, today=today
    )
    return {
        "income_30d": adj_inc - base["income_30d"],
        "expense_30d": adj_exp - base["expense_30d"],
        "net_worth": adj_assets - summary.total_value,
    }
