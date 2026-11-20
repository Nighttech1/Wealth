from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

ScenarioTarget = Literal[
    "expenses",
    "income",
    "assets",
    "investments",
    "net_worth",
]

RULE_TARGETS = frozenset(
    {"expenses", "income", "assets", "investments", "net_worth", "securities"}
)


class ScenarioRule(BaseModel):
    """Один модификатор overlay для будущих периодов."""

    target: str
    multiplier: float = 1.0
    add: float = 0.0
    start_date: date | None = None
    end_date: date | None = None
    label: str | None = None

    @field_validator("target")
    @classmethod
    def normalize_target(cls, v: str) -> str:
        t = v.strip().lower()
        if t == "securities":
            return "investments"
        if t not in RULE_TARGETS:
            raise ValueError(f"unknown target: {v}")
        return t if t != "securities" else "investments"


class MacroShocks(BaseModel):
    """Макро-шоки (группа правил)."""

    rules: list[ScenarioRule] = Field(default_factory=list)


class UserActions(BaseModel):
    """Действия пользователя (группа правил)."""

    rules: list[ScenarioRule] = Field(default_factory=list)


class ScenarioRulesDocument(BaseModel):
    """Корневой документ rules_payload."""

    rules: list[ScenarioRule] = Field(default_factory=list)
    macro_shocks: list[ScenarioRule] = Field(default_factory=list)
    user_actions: list[ScenarioRule] = Field(default_factory=list)

    def all_rules(self) -> list[ScenarioRule]:
        return [*self.rules, *self.macro_shocks, *self.user_actions]


class ScenarioOut(BaseModel):
    id: UUID
    user_id: UUID
    name: str
    description: str | None = None
    rules_payload: list[dict[str, Any]] = Field(default_factory=list)
    is_active: bool = False
    created_at: datetime


class ScenarioCreate(BaseModel):
    name: str
    description: str | None = None
    rules_payload: list[dict[str, Any]] = Field(default_factory=list)
    is_active: bool = False


class ScenarioUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    rules_payload: list[dict[str, Any]] | None = None
    is_active: bool | None = None


class ScenarioParseRequest(BaseModel):
    text: str = Field(min_length=3, max_length=4000)


class ScenarioParseResponse(BaseModel):
    rules_payload: list[dict[str, Any]]
    rules: list[ScenarioRule]
    source: str = "llm"


class ScenarioSummaryResponse(BaseModel):
    scenario_id: UUID
    bullets: list[str]
    delta: dict[str, float] = Field(default_factory=dict)


class HorizonKpi(BaseModel):
    years: int
    capital: float
    roi_percent: float
    net_flow_monthly: float


class ScenarioCompareRow(BaseModel):
    scenario_id: UUID | None = None
    name: str
    is_baseline: bool = False
    horizons: list[HorizonKpi] = Field(default_factory=list)


class ScenarioCompareOut(BaseModel):
    currency: str = "RUB"
    baseline_net_worth: float
    rows: list[ScenarioCompareRow] = Field(default_factory=list)


