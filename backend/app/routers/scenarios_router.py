from uuid import UUID

from fastapi import APIRouter, HTTPException, Query

from app.scenario_models import (
    ScenarioCompareOut,
    ScenarioCreate,
    ScenarioOut,
    ScenarioParseRequest,
    ScenarioParseResponse,
    ScenarioSummaryResponse,
    ScenarioUpdate,
)
from app.services.scenario_ai_parser import parse_scenario_text, summarize_delta_bullets
from app.services.scenarios_service import (
    compare_scenarios,
    compute_scenario_delta,
    create_scenario,
    delete_scenario,
    get_scenario,
    list_scenarios,
    update_scenario,
)
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/scenarios", tags=["scenarios"])


@router.get("", response_model=list[ScenarioOut])
def get_scenarios() -> list[ScenarioOut]:
    user_id = get_or_create_default_user_id()
    return list_scenarios(user_id)


@router.post("", response_model=ScenarioOut, status_code=201)
def post_scenario(body: ScenarioCreate) -> ScenarioOut:
    user_id = get_or_create_default_user_id()
    return create_scenario(user_id, body)


@router.get("/compare", response_model=ScenarioCompareOut)
def get_compare(
    ids: str = Query("", description="UUID сценариев через запятую"),
) -> ScenarioCompareOut:
    user_id = get_or_create_default_user_id()
    scenario_ids: list[UUID] = []
    for part in ids.split(","):
        part = part.strip()
        if part:
            scenario_ids.append(UUID(part))
    return compare_scenarios(user_id, scenario_ids)


@router.post("/parse", response_model=ScenarioParseResponse)
async def parse_scenario(body: ScenarioParseRequest) -> ScenarioParseResponse:
    try:
        return await parse_scenario_text(body.text)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/{scenario_id}", response_model=ScenarioOut)
def get_one_scenario(scenario_id: UUID) -> ScenarioOut:
    user_id = get_or_create_default_user_id()
    scenario = get_scenario(user_id, scenario_id)
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found")
    return scenario


@router.patch("/{scenario_id}", response_model=ScenarioOut)
def patch_scenario(scenario_id: UUID, body: ScenarioUpdate) -> ScenarioOut:
    user_id = get_or_create_default_user_id()
    updated = update_scenario(user_id, scenario_id, body)
    if not updated:
        raise HTTPException(status_code=404, detail="Scenario not found")
    return updated


@router.delete("/{scenario_id}", status_code=204)
def remove_scenario(scenario_id: UUID) -> None:
    user_id = get_or_create_default_user_id()
    if not delete_scenario(user_id, scenario_id):
        raise HTTPException(status_code=404, detail="Scenario not found")


@router.post("/{scenario_id}/summary", response_model=ScenarioSummaryResponse)
async def scenario_summary(scenario_id: UUID) -> ScenarioSummaryResponse:
    user_id = get_or_create_default_user_id()
    scenario = get_scenario(user_id, scenario_id)
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found")
    delta = compute_scenario_delta(user_id, scenario_id)
    bullets = await summarize_delta_bullets(delta, scenario.name)
    return ScenarioSummaryResponse(scenario_id=scenario_id, bullets=bullets, delta=delta)
