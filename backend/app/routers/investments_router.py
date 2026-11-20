from uuid import UUID

from fastapi import APIRouter, Query

from app.api_models import InvestmentsOut
from app.services.scenario_apply import apply_scenario_to_investments
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/investments", tags=["investments"])


@router.get("", response_model=InvestmentsOut)
def list_investments(
    scenario_id: UUID | None = Query(None, description="ID сценария overlay"),
) -> InvestmentsOut:
    user_id = get_or_create_default_user_id()
    return apply_scenario_to_investments(user_id, scenario_id)
