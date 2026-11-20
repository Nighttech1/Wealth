import os

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


@pytest.mark.skipif(not os.environ.get("DATABASE_URL"), reason="DATABASE_URL not set")
def test_db_health_ok() -> None:
    r = client.get("/db/health")
    assert r.status_code == 200
    body = r.json()
    assert body.get("db") == "ok"
