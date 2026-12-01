from psycopg.rows import dict_row
from pydantic import BaseModel, Field
from fastapi import APIRouter, HTTPException, Query

from app.bank_category_mapping import (
    BankCategoryMapping,
    BankCategoryMappingCreate,
    BankCategoryMappingsOut,
    MappingBatch,
    list_mappings_for_bank,
    upsert_mapping,
)
from app.bank_constants import SUPPORTED_BANKS
from app.budget_categories_catalog import owner_budget_categories
from app.db import db_connection
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/settings", tags=["settings"])


@router.get("/category-mappings", response_model=BankCategoryMappingsOut)
def get_category_mappings(
    bank: str = Query(..., min_length=1, description="Ключ банка: vtb, …"),
) -> BankCategoryMappingsOut:
    bank_key = bank.strip().lower()
    if bank_key not in SUPPORTED_BANKS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported bank. Supported: {', '.join(sorted(SUPPORTED_BANKS))}",
        )
    user_id = get_or_create_default_user_id()
    with db_connection() as conn:
        catalog = owner_budget_categories(conn, user_id)
        mappings = list_mappings_for_bank(conn, user_id, bank_key, catalog)
    return BankCategoryMappingsOut(
        bank_key=bank_key,
        bank_label=SUPPORTED_BANKS[bank_key],
        mappings=mappings,
        budget_categories=list(catalog.values()),
    )


@router.get("/budget-categories")
def get_budget_categories() -> dict:
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        return {"categories": list(owner_budget_categories(conn, owner).values())}


@router.post("/category-mappings", response_model=BankCategoryMapping)
def save_category_mapping(body: BankCategoryMappingCreate) -> BankCategoryMapping:
    bank_key = body.bank_key.strip().lower()
    if bank_key not in SUPPORTED_BANKS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported bank. Supported: {', '.join(sorted(SUPPORTED_BANKS))}",
        )
    user_id = get_or_create_default_user_id()
    line_id = body.internal_budget_line_id
    with db_connection() as conn:
        try:
            result = upsert_mapping(
                conn,
                user_id,
                bank_key,
                body.raw_bank_category,
                line_id,
            )
            conn.commit()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return result


@router.put("/category-mappings")
def save_category_mapping_batch(body: MappingBatch) -> dict:
    bank = body.bank_key.strip().lower()
    if bank not in SUPPORTED_BANKS:
        raise HTTPException(400, "Неизвестный банк")
    owner = get_or_create_default_user_id()
    try:
        with db_connection() as conn:
            # Use a stable lock order if two devices save overlapping rules.
            for raw, line in sorted(body.changes.items()):
                upsert_mapping(conn, owner, bank, raw, line)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"saved": len(body.changes)}


class SyncInterval(BaseModel):
    minutes: int = Field(ge=15, le=1440, strict=True)


@router.get("/synchronization")
def synchronization():
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            fields = "SELECT interval_minutes,last_success,last_attempt,error FROM wealth_sync_schedule WHERE user_id=%s"
            schedule = cur.execute(fields,(owner,)).fetchone()
            if schedule:
                return schedule
            cur.execute("INSERT INTO wealth_sync_schedule(user_id) VALUES (%s) ON CONFLICT DO NOTHING", (owner,))
            return cur.execute(fields,(owner,)).fetchone()


@router.put("/synchronization")
def set_synchronization(body: SyncInterval):
    owner = get_or_create_default_user_id()
    with db_connection() as conn:
        conn.execute("""INSERT INTO wealth_sync_schedule(user_id, interval_minutes) VALUES (%s,%s)
            ON CONFLICT(user_id) DO UPDATE SET interval_minutes=excluded.interval_minutes,
            next_sync=CASE WHEN wealth_sync_schedule.error IS NULL THEN
                coalesce(wealth_sync_schedule.last_success + make_interval(mins => excluded.interval_minutes), now())
                ELSE wealth_sync_schedule.next_sync END""", (owner, body.minutes))
        conn.execute("""UPDATE tinvest_connections b SET next_sync=s.next_sync
            FROM wealth_sync_schedule s WHERE b.user_id=s.user_id AND s.user_id=%s
            AND b.last_sync IS NOT NULL AND b.error IS NULL""", (owner,))
    return synchronization()
