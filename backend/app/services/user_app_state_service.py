"""Хранение снимка localStorage (ключи finance-*) в PostgreSQL."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from psycopg.rows import dict_row

from app.db import db_connection
from app.services.sync_guards import (
    find_destructive_key_clears,
    has_meaningful_keys,
)

FINANCE_PREFIX = "finance-"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def filter_finance_keys(keys: dict[str, str]) -> dict[str, str]:
    return {
        k: v
        for k, v in keys.items()
        if isinstance(k, str) and k.startswith(FINANCE_PREFIX) and isinstance(v, str)
    }


def get_user_app_state(user_id: UUID) -> dict[str, Any] | None:
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT state, updated_at
                FROM public.user_app_state
                WHERE user_id = %s
                """,
                (user_id,),
            )
            row = cur.fetchone()
        conn.commit()
    if not row:
        return None
    state = row["state"] or {}
    updated_at = state.get("updated_at")
    if not updated_at and row["updated_at"]:
        updated_at = row["updated_at"].isoformat().replace("+00:00", "Z")
    return {
        "keys": filter_finance_keys(state.get("keys") or {}),
        "updated_at": updated_at or _utc_now_iso(),
    }


def upsert_user_app_state(
    user_id: UUID,
    keys: dict[str, str],
    updated_at: str,
    *,
    force_empty_sync: bool = False,
    expected_revision: str | None = None,
) -> dict[str, Any]:
    filtered = filter_finance_keys(keys)

    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            # Serialize the first insert as well as updates from multiple devices.
            cur.execute("SELECT id FROM users WHERE id=%s FOR UPDATE", (user_id,))
            cur.execute(
                """
                SELECT state
                FROM public.user_app_state
                WHERE user_id = %s
                FOR UPDATE
                """,
                (user_id,),
            )
            row = cur.fetchone()
            revision = ((row["state"] or {}).get("updated_at") or "") if row else ""
            if expected_revision is not None and revision != expected_revision:
                return {"conflict": True, "reason": "revision_changed", "keys": {},
                        "updated_at": revision, "message": "Данные изменились во время синхронизации"}
            if row:
                existing_at = (row["state"] or {}).get("updated_at") or ""
                existing_keys = filter_finance_keys((row["state"] or {}).get("keys") or {})

                if existing_at and existing_at > updated_at:
                    conn.commit()
                    return {
                        "conflict": True,
                        "reason": "newer_on_server",
                        "message": "На сервере более новая версия данных",
                        "keys": existing_keys,
                        "updated_at": existing_at,
                    }

                if not force_empty_sync:
                    destructive = find_destructive_key_clears(existing_keys, filtered)
                    if destructive:
                        conn.commit()
                        return {
                            "conflict": True,
                            "reason": "destructive_clear",
                            "message": f"Отклонено: попытка затереть разделы: {', '.join(destructive)}",
                            "keys": existing_keys,
                            "updated_at": existing_at or _utc_now_iso(),
                        }

                    if has_meaningful_keys(existing_keys) and not has_meaningful_keys(filtered):
                        conn.commit()
                        return {
                            "conflict": True,
                            "reason": "empty_push",
                            "message": "Отклонено: входящий дамп пустой, на сервере есть данные",
                            "keys": existing_keys,
                            "updated_at": existing_at or _utc_now_iso(),
                        }

                merged_keys = {**existing_keys, **filtered}
                payload = {"keys": merged_keys, "updated_at": updated_at}
            else:
                if not force_empty_sync and not has_meaningful_keys(filtered):
                    conn.commit()
                    return {
                        "conflict": True,
                        "reason": "empty_push",
                        "message": "Отклонено: нельзя создать пустое состояние на сервере",
                        "keys": {},
                        "updated_at": updated_at,
                    }
                payload = {"keys": filtered, "updated_at": updated_at}

            cur.execute(
                """
                INSERT INTO public.user_app_state (user_id, state, updated_at)
                VALUES (%s, %s::jsonb, now())
                ON CONFLICT (user_id) DO UPDATE
                SET state = EXCLUDED.state,
                    updated_at = now()
                """,
                (user_id, json.dumps(payload)),
            )
            cur.execute(
                """
                SELECT state, updated_at
                FROM public.user_app_state
                WHERE user_id = %s
                """,
                (user_id,),
            )
            saved = cur.fetchone()
        conn.commit()

    state = saved["state"] or {}
    return {
        "conflict": False,
        "keys": filter_finance_keys(state.get("keys") or {}),
        "updated_at": state.get("updated_at") or updated_at,
    }
