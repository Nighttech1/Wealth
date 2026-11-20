import os
from uuid import UUID

from fastapi import APIRouter, Query
from psycopg import connect
from psycopg.rows import dict_row

from app.api_models import DashboardOut, TransactionOut
from app.db import db_connection, get_dsn
from app.services.budget_scenario import build_budget_out
from app.services.scenario_apply import build_assets_summary_with_scenario
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/dashboard", tags=["dashboard"])


def _db_ping() -> str:
    dsn = os.environ.get("DATABASE_URL", "").strip()
    if not dsn:
        return "skipped"
    try:
        with connect(dsn) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                cur.fetchone()
        return "ok"
    except Exception:  # noqa: BLE001
        return "error"


@router.get("", response_model=DashboardOut)
def get_dashboard(
    scenario_id: UUID | None = Query(None, description="ID сценария overlay"),
) -> DashboardOut:
    user_id = get_or_create_default_user_id()
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                "SELECT email, display_name FROM public.users WHERE id = %s",
                (user_id,),
            )
            user = cur.fetchone()
            cur.execute(
                "SELECT COUNT(*) AS c FROM public.assets WHERE user_id = %s",
                (user_id,),
            )
            assets_count = int(cur.fetchone()["c"])
            cur.execute(
                "SELECT COUNT(*) AS c FROM public.transactions WHERE user_id = %s",
                (user_id,),
            )
            tx_count = int(cur.fetchone()["c"])
            cur.execute(
                """
                SELECT id, asset_id, external_id, amount, currency, category, occurred_at
                FROM public.transactions
                WHERE user_id = %s
                ORDER BY occurred_at DESC
                LIMIT 5
                """,
                (user_id,),
            )
            recent = cur.fetchall()

    assets_summary = build_assets_summary_with_scenario(user_id, scenario_id)
    budget = build_budget_out(user_id, scenario_id)

    return DashboardOut(
        user_id=user_id,
        email=user["email"],
        display_name=user.get("display_name"),
        assets_count=assets_count,
        transactions_count=tx_count,
        net_worth_estimate=assets_summary.total_value,
        income_30d=budget.income_30d,
        expense_30d=budget.expense_30d,
        api_status="ok",
        db_status=_db_ping(),
        recent_transactions=[TransactionOut(**r) for r in recent],
        scenario_id=scenario_id,
        scenario_applied=bool(scenario_id and (budget.scenario_applied or assets_summary.scenario_applied)),
    )
