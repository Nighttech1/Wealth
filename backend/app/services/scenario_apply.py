"""Применение overlay-сценария к агрегированным показателям."""

from __future__ import annotations

from datetime import date
from uuid import UUID

from app.api_models import AssetKindSummary, AssetOut, AssetsSummaryOut, InvestmentsOut
from app.services.assets_service import build_assets_summary, list_assets_for_user, _asset_value
from app.services.scenarios_service import load_rules_for_scenario
from app.services.simulation_engine import apply_rules_to_value


def _current_month() -> date:
    today = date.today()
    return today.replace(day=1)


def apply_scenario_to_assets_summary(
    user_id: UUID,
    base: AssetsSummaryOut,
    scenario_id: UUID | None,
) -> AssetsSummaryOut:
    rules = load_rules_for_scenario(user_id, scenario_id)
    if not rules:
        return base.model_copy(update={"scenario_id": scenario_id, "scenario_applied": False})

    month = _current_month()
    today = date.today()
    items: list[AssetOut] = []
    by_kind: dict[str, AssetKindSummary] = {}
    total = 0.0

    for asset in base.items:
        val = apply_rules_to_value(
            asset.value, "assets", rules, point_month=month, today=today
        )
        val = apply_rules_to_value(
            val, "net_worth", rules, point_month=month, today=today
        )
        updated = asset.model_copy(update={"value": val})
        items.append(updated)
        total += val
        cat = asset.category_slug or asset.kind
        if cat not in by_kind:
            by_kind[cat] = AssetKindSummary(
                kind=cat,
                label=next((k.label for k in base.by_kind if k.kind == cat), cat),
                count=0,
                total_value=0.0,
            )
        entry = by_kind[cat]
        by_kind[cat] = entry.model_copy(
            update={"count": entry.count + 1, "total_value": entry.total_value + val}
        )

    return AssetsSummaryOut(
        total_assets=len(items),
        total_value=total,
        currency=base.currency,
        by_kind=sorted(by_kind.values(), key=lambda x: -x.total_value),
        items=items,
        scenario_id=scenario_id,
        scenario_applied=True,
    )


def apply_scenario_to_investments(
    user_id: UUID,
    scenario_id: UUID | None,
) -> InvestmentsOut:
    all_assets = list_assets_for_user(user_id)
    items = [a for a in all_assets if a.kind == "securities"]
    rules = load_rules_for_scenario(user_id, scenario_id)
    if not rules:
        total = sum(_asset_value(a.meta) for a in items)
        return InvestmentsOut(
            total_value=total,
            count=len(items),
            items=items,
            scenario_id=scenario_id,
            scenario_applied=False,
        )

    month = _current_month()
    today = date.today()
    adjusted: list[AssetOut] = []
    total = 0.0
    for asset in items:
        val = apply_rules_to_value(
            asset.value, "investments", rules, point_month=month, today=today
        )
        adjusted.append(asset.model_copy(update={"value": val}))
        total += val

    return InvestmentsOut(
        total_value=total,
        count=len(adjusted),
        items=adjusted,
        scenario_id=scenario_id,
        scenario_applied=True,
    )


def build_assets_summary_with_scenario(user_id: UUID, scenario_id: UUID | None) -> AssetsSummaryOut:
    base = build_assets_summary(user_id)
    return apply_scenario_to_assets_summary(user_id, base, scenario_id)


def build_portfolio_with_scenario(user_id: UUID, scenario_id: UUID | None):
    from app.api_models import PortfolioOut
    from app.services.assets_service import build_portfolio

    base = build_portfolio(user_id)
    if not scenario_id:
        return base
    rules = load_rules_for_scenario(user_id, scenario_id)
    if not rules:
        return base

    month = _current_month()
    today = date.today()
    categories = []
    net = 0.0
    for cat in base.categories:
        cat_total = apply_rules_to_value(
            cat.total_value, "assets", rules, point_month=month, today=today
        )
        cat_total = apply_rules_to_value(
            cat_total, "net_worth", rules, point_month=month, today=today
        )
        items = []
        for asset in cat.assets:
            val = apply_rules_to_value(
                asset.value, "assets", rules, point_month=month, today=today
            )
            items.append(asset.model_copy(update={"value": val}))
        categories.append(cat.model_copy(update={"total_value": cat_total, "assets": items}))
        net += cat_total

    return PortfolioOut(net_worth=net, currency=base.currency, categories=categories)
