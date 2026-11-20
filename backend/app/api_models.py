from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    display_name: str | None = None


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: UUID
    email: str
    display_name: str | None = None


class AssetKindSummary(BaseModel):
    kind: str
    label: str
    count: int
    total_value: float


class AssetOut(BaseModel):
    id: UUID
    kind: str
    name: str
    category_slug: str | None = None
    description: str | None = None
    meta: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    value: float = 0.0


class AssetsSummaryOut(BaseModel):
    total_assets: int
    total_value: float
    currency: str = "RUB"
    by_kind: list[AssetKindSummary] = Field(default_factory=list)
    items: list[AssetOut] = Field(default_factory=list)
    scenario_id: UUID | None = None
    scenario_applied: bool = False


class AssetCategoryOut(BaseModel):
    """Категория активов (виджет на дашборде)."""

    slug: str
    title: str
    color: str
    total_value: float
    sort_order: int = 0
    assets: list[AssetOut] = Field(default_factory=list)


class PortfolioOut(BaseModel):
    net_worth: float
    currency: str = "RUB"
    categories: list[AssetCategoryOut] = Field(default_factory=list)


class AssetCategoryCreate(BaseModel):
    slug: str | None = None
    title: str
    color: str = "#22d3ee"


class AssetCreate(BaseModel):
    category_slug: str
    name: str
    value: float = 0.0
    description: str | None = None
    kind: str = "asset"
    meta: dict[str, Any] = Field(default_factory=dict)


class MonthlyCashflowPoint(BaseModel):
    period: str
    income: float
    expense: float
    is_fact: bool


class BudgetOut(BaseModel):
    income_30d: float
    expense_30d: float
    balance_30d: float
    currency: str = "RUB"
    transactions_count: int = 0
    scenario_id: UUID | None = None
    scenario_applied: bool = False
    cashflow_forecast: list[MonthlyCashflowPoint] = Field(default_factory=list)


class InvestmentsOut(BaseModel):
    total_value: float
    count: int
    currency: str = "RUB"
    items: list[AssetOut] = Field(default_factory=list)
    scenario_id: UUID | None = None
    scenario_applied: bool = False


class TransactionOut(BaseModel):
    id: UUID
    asset_id: UUID | None = None
    external_id: str | None = None
    amount: float
    currency: str
    category: str | None = None
    occurred_at: datetime


class DashboardOut(BaseModel):
    user_id: UUID
    email: str
    display_name: str | None = None
    assets_count: int
    transactions_count: int
    net_worth_estimate: float
    income_30d: float
    expense_30d: float
    api_status: str
    db_status: str
    recent_transactions: list[TransactionOut] = Field(default_factory=list)
    scenario_id: UUID | None = None
    scenario_applied: bool = False
