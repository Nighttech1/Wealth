from collections.abc import Generator
from contextlib import contextmanager

from psycopg import Connection, connect

from app.config import settings


def get_dsn() -> str:
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is not set")
    return settings.database_url


@contextmanager
def db_connection() -> Generator[Connection, None, None]:
    with connect(get_dsn(), autocommit=False) as conn:
        yield conn
