"""Синхронизация снимка finance-* localStorage с PostgreSQL."""

from __future__ import annotations

from pydantic import BaseModel, Field

from fastapi import APIRouter, Header, HTTPException

from app.services.user_app_state_service import get_user_app_state, upsert_user_app_state
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/sync", tags=["sync"])


class SyncStateOut(BaseModel):
    keys: dict[str, str] = Field(default_factory=dict)
    updated_at: str | None = None


class SyncStateIn(BaseModel):
    keys: dict[str, str] = Field(default_factory=dict)
    updated_at: str = Field(..., min_length=10)
    forceEmptySync: bool = False
    expected_revision: str | None = None


class SyncPutOut(BaseModel):
    ok: bool
    conflict: bool = False
    keys: dict[str, str] = Field(default_factory=dict)
    updated_at: str


@router.get("/state", response_model=SyncStateOut)
def get_sync_state() -> SyncStateOut:
    user_id = get_or_create_default_user_id()
    row = get_user_app_state(user_id)
    if not row:
        return SyncStateOut(keys={}, updated_at=None)
    return SyncStateOut(keys=row["keys"], updated_at=row["updated_at"])


@router.put("/state", response_model=SyncPutOut)
def put_sync_state(
    body: SyncStateIn,
    x_force_empty_sync: str | None = Header(default=None, alias="X-Force-Empty-Sync"),
) -> SyncPutOut:
    user_id = get_or_create_default_user_id()
    force_empty = body.forceEmptySync or x_force_empty_sync == "1"
    result = upsert_user_app_state(
        user_id,
        body.keys,
        body.updated_at,
        force_empty_sync=force_empty,
        expected_revision=body.expected_revision,
    )
    if result.get("conflict"):
        raise HTTPException(
            status_code=409,
            detail={
                "message": result.get("message", "Конфликт синхронизации"),
                "reason": result.get("reason"),
                "keys": result["keys"],
                "updated_at": result["updated_at"],
            },
        )
    return SyncPutOut(
        ok=True,
        conflict=False,
        keys=result["keys"],
        updated_at=result["updated_at"],
    )
