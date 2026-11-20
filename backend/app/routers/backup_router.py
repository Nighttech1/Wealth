"""Экспорт данных PostgreSQL (только чтение) для резервного копирования."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException
from psycopg.rows import dict_row

from app.db import db_connection
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/backup", tags=["backup"])

TABLES = (
    "users",
    "assets",
    "transactions",
    "portfolio_history",
    "raw_data_lake",
    "scenarios",
    "bank_category_mapping",
    "parsing_requests",
)


def _json_safe(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, dict):
        return {k: _json_safe(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_json_safe(v) for v in value]
    return value


def _fetch_table(cur, table: str, user_id: UUID) -> list[dict[str, Any]]:
    try:
        cur.execute(f"SELECT * FROM {table} WHERE user_id = %s", (user_id,))
        return [_json_safe(dict(r)) for r in cur.fetchall()]
    except Exception:  # noqa: BLE001
        cur.connection.rollback()
        cur.execute(f"SELECT * FROM {table}")
        return [_json_safe(dict(r)) for r in cur.fetchall()]


@router.get("/export")
def export_backup() -> dict[str, Any]:
    """JSON-снимок таблиц текущего пользователя (только чтение)."""
    user_id = get_or_create_default_user_id()
    payload: dict[str, Any] = {
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "user_id": str(user_id),
        "tables": {},
    }

    try:
        with db_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cur:
                for table in TABLES:
                    payload["tables"][table] = _fetch_table(cur, table, user_id)
            conn.commit()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return payload
