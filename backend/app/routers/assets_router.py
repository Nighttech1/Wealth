from uuid import UUID

from fastapi import APIRouter, HTTPException, Query

from app.api_models import (
    AssetCategoryCreate,
    AssetCategoryOut,
    AssetCreate,
    AssetOut,
    AssetsSummaryOut,
    PortfolioOut,
)
from app.asset_categories import ASSET_CATEGORY_SLUGS, SYSTEM_CATEGORY_SLUGS
from app.services.assets_service import (
    create_asset,
    create_category,
    list_assets_for_user,
)
from app.services.scenario_apply import (
    build_assets_summary_with_scenario,
    build_portfolio_with_scenario,
)
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/assets", tags=["assets"])


@router.get("/categories", response_model=dict)
def list_asset_categories() -> dict:
    """Справочник системных категорий активов (виджеты)."""
    return {
        "categories": [
            {"slug": slug, "title": title, "is_system": slug in SYSTEM_CATEGORY_SLUGS}
            for slug, title in ASSET_CATEGORY_SLUGS.items()
        ]
    }


@router.get("/portfolio", response_model=PortfolioOut)
def portfolio(
    scenario_id: UUID | None = Query(None, description="ID сценария overlay"),
) -> PortfolioOut:
    user_id = get_or_create_default_user_id()
    return build_portfolio_with_scenario(user_id, scenario_id)


@router.get("/summary", response_model=AssetsSummaryOut)
def assets_summary(
    scenario_id: UUID | None = Query(None, description="ID сценария overlay"),
) -> AssetsSummaryOut:
    user_id = get_or_create_default_user_id()
    return build_assets_summary_with_scenario(user_id, scenario_id)


@router.get("", response_model=list[AssetOut])
def list_assets() -> list[AssetOut]:
    user_id = get_or_create_default_user_id()
    return list_assets_for_user(user_id)


@router.post("/categories", response_model=AssetCategoryOut, status_code=201)
def post_category(body: AssetCategoryCreate) -> AssetCategoryOut:
    user_id = get_or_create_default_user_id()
    try:
        return create_category(user_id, body)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("", response_model=AssetOut, status_code=201)
def post_asset(body: AssetCreate) -> AssetOut:
    user_id = get_or_create_default_user_id()
    allowed = set(ASSET_CATEGORY_SLUGS.keys())
    if body.category_slug not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"category_slug must be one of: {', '.join(sorted(allowed))}",
        )
    try:
        return create_asset(user_id, body)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=str(exc)) from exc
