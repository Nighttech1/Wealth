from fastapi import APIRouter, Query
from psycopg.rows import dict_row

from app.api_models import TransactionOut
from app.db import db_connection
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/transactions", tags=["transactions"])


@router.get("", response_model=list[TransactionOut])
def list_transactions(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> list[TransactionOut]:
    user_id = get_or_create_default_user_id()
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT id, asset_id, external_id, amount, currency, category, occurred_at
                FROM public.transactions
                WHERE user_id = %s
                ORDER BY occurred_at DESC
                LIMIT %s OFFSET %s
                """,
                (user_id, limit, offset),
            )
            rows = cur.fetchall()
    return [TransactionOut(**r) for r in rows]
