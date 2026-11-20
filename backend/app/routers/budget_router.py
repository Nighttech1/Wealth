from uuid import UUID

from fastapi import APIRouter, Query

from app.api_models import BudgetOut
from app.services.budget_scenario import build_budget_out
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/budget", tags=["budget"])


@router.get("", response_model=BudgetOut)
def get_budget(
    scenario_id: UUID | None = Query(None, description="ID сценария overlay"),
) -> BudgetOut:
    user_id = get_or_create_default_user_id()
    return build_budget_out(user_id, scenario_id)
