"""
Проверка PostgreSQL (свой сервер / Docker): пользователи, raw_data_lake, transactions,
имитация «запроса только своих строк» (как будет делать API).

Запуск из корня репозитория:
  python scripts/db_smoke_test.py

Переменные (см. .env.example):
  DATABASE_URL — строка подключения psycopg3, например
  postgresql://finance:finance@localhost:5432/finance

Без DATABASE_URL: код 0 и SKIP.
Если REQUIRE_DATABASE=1 — без DATABASE_URL код выхода 1.
"""
from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


def _load_env_file(path: Path) -> None:
    if not path.is_file():
        return
    text = path.read_text(encoding="utf-8")
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key:
            os.environ[key] = val


def _load_env() -> None:
    _load_env_file(REPO_ROOT / ".env")


def main() -> int:
    _load_env()
    dsn = os.environ.get("DATABASE_URL", "").strip()
    strict = os.environ.get("REQUIRE_DATABASE", "").lower() in ("1", "true", "yes")

    if not dsn:
        msg = "Задайте DATABASE_URL в .env или в окружении"
        if strict:
            print(f"ERROR: {msg}", file=sys.stderr)
            return 1
        print(f"SKIP: {msg}")
        return 0

    from psycopg import connect
    from psycopg.rows import dict_row

    suffix = uuid.uuid4().hex[:10]
    email_a = f"smoke_a_{suffix}@example.invalid"
    email_b = f"smoke_b_{suffix}@example.invalid"

    with connect(dsn, row_factory=dict_row) as conn:
        with conn.transaction():
            row_a = conn.execute(
                """
                INSERT INTO public.users (email, display_name)
                VALUES (%s, %s)
                RETURNING id
                """,
                (email_a, "Smoke A"),
            ).fetchone()
            row_b = conn.execute(
                """
                INSERT INTO public.users (email, display_name)
                VALUES (%s, %s)
                RETURNING id
                """,
                (email_b, "Smoke B"),
            ).fetchone()
            if not row_a or not row_b:
                raise RuntimeError("INSERT users вернул пустой результат")
            uid_a = row_a["id"]
            uid_b = row_b["id"]

            raw = conn.execute(
                """
                INSERT INTO public.raw_data_lake (user_id, source, payload)
                VALUES (%s, %s, %s::jsonb)
                RETURNING id
                """,
                (uid_a, "smoke_test", '{"step": "raw_lake"}'),
            ).fetchone()
            if not raw:
                raise RuntimeError("INSERT raw_data_lake вернул пустой результат")
            raw_id = raw["id"]

            own = conn.execute(
                """
                SELECT id FROM public.raw_data_lake
                WHERE id = %s AND user_id = %s
                """,
                (raw_id, uid_a),
            ).fetchall()
            if len(own) != 1:
                raise RuntimeError("ожидалась одна строка raw_data_lake для пользователя A")

            other = conn.execute(
                """
                SELECT id FROM public.raw_data_lake
                WHERE id = %s AND user_id = %s
                """,
                (raw_id, uid_b),
            ).fetchall()
            if len(other) != 0:
                raise RuntimeError(
                    "имитация API: пользователь B не должен получить строку A при фильтре user_id"
                )

            conn.execute(
                """
                INSERT INTO public.transactions
                  (user_id, external_id, amount, currency, category, occurred_at)
                VALUES (%s, %s, %s, %s, %s, TIMESTAMPTZ '2025-05-13 12:00:00+00')
                """,
                (uid_a, f"smoke-{suffix}", "100.0000", "RUB", "test"),
            )

            conn.execute("DELETE FROM public.users WHERE id IN (%s, %s)", (uid_a, uid_b))

    print("OK: db_smoke_test (Postgres, вставки, изоляция по user_id в запросе)")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        raise SystemExit(1)
