import os
import uuid

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("INGEST_API_KEY", "test-ingest-key")
os.environ.setdefault(
    "DATABASE_URL", "postgresql://finance:finance@localhost:5433/finance"
)

pytestmark = pytest.mark.skipif(
    not os.environ.get("DATABASE_URL"),
    reason="DATABASE_URL not set",
)


@pytest.fixture
def client() -> TestClient:
    from app.main import app

    return TestClient(app)


@pytest.fixture
def auth_headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {os.environ['INGEST_API_KEY']}"}


@pytest.fixture
def db_user_id():
    from psycopg import connect

    dsn = os.environ["DATABASE_URL"]
    uid = uuid.uuid4()
    email = f"ingest_test_{uid.hex[:10]}@example.invalid"
    with connect(dsn) as conn:
        conn.execute(
            "INSERT INTO public.users (id, email) VALUES (%s, %s)",
            (uid, email),
        )
        conn.commit()
    yield uid
    with connect(dsn) as conn:
        conn.execute("DELETE FROM public.users WHERE id = %s", (uid,))
        conn.commit()
