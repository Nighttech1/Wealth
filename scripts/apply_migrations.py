"""
Применяет все .sql из db/migrations/ по имени (лексикографически) к базе DATABASE_URL.

Пример:
  set DATABASE_URL=postgresql://user:pass@localhost:5432/finance
  python scripts/apply_migrations.py
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
MIGRATIONS = REPO / "db" / "migrations"


def main() -> int:
    dsn = os.environ.get("DATABASE_URL", "").strip()
    if not dsn:
        print("ERROR: задайте переменную окружения DATABASE_URL", file=sys.stderr)
        return 1
    if not MIGRATIONS.is_dir():
        print(f"ERROR: нет каталога {MIGRATIONS}", file=sys.stderr)
        return 1

    from psycopg import connect

    files = sorted(p for p in MIGRATIONS.glob("*.sql") if p.is_file())
    if not files:
        print(f"ERROR: в {MIGRATIONS} нет .sql файлов", file=sys.stderr)
        return 1

    with connect(dsn, autocommit=True) as conn:
        for path in files:
            sql = path.read_text(encoding="utf-8")
            print(f"Applying {path.name} ...")
            conn.execute(sql)
    print("OK: migrations applied")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
