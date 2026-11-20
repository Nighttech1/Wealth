"""Настройка «парсер банковских сайтов включён»."""

from __future__ import annotations

from uuid import UUID

from psycopg import Connection


def get_bank_parser_enabled(conn: Connection, user_id: UUID) -> bool:
    row = conn.execute(
        "SELECT bank_parser_enabled FROM public.users WHERE id = %s",
        (user_id,),
    ).fetchone()
    if not row:
        return True
    return bool(row[0])


def set_bank_parser_enabled(conn: Connection, user_id: UUID, enabled: bool) -> bool:
    conn.execute(
        """
        UPDATE public.users
        SET bank_parser_enabled = %s
        WHERE id = %s
        """,
        (enabled, user_id),
    )
    return enabled
