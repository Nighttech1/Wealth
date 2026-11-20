import uuid

import pytest
from psycopg import connect


@pytest.fixture(autouse=True)
def restore_parser_enabled(client) -> None:
    """После каждого теста снова включаем парсер."""
    yield
    client.put("/api/v1/parsing/parser-status", json={"enabled": True})


def test_parsing_parser_status_get_put(client) -> None:
    r = client.get("/api/v1/parsing/parser-status")
    assert r.status_code == 200
    assert r.json()["enabled"] is True

    r_off = client.put("/api/v1/parsing/parser-status", json={"enabled": False})
    assert r_off.status_code == 200
    assert r_off.json()["enabled"] is False

    r_on = client.put("/api/v1/parsing/parser-status", json={"enabled": True})
    assert r_on.json()["enabled"] is True


def test_ingest_parser_status_requires_token(client) -> None:
    r = client.get("/api/v1/ingest/parser-status")
    assert r.status_code == 401


def test_ingest_parser_status_with_token(client, auth_headers) -> None:
    r = client.get("/api/v1/ingest/parser-status", headers=auth_headers)
    assert r.status_code == 200
    assert "enabled" in r.json()


def test_vtb_ingest_blocked_when_parser_disabled(client, auth_headers) -> None:
    r_off = client.put("/api/v1/parsing/parser-status", json={"enabled": False})
    assert r_off.status_code == 200

    ext = f"blocked-{uuid.uuid4().hex[:8]}"
    r = client.post(
        "/api/v1/ingest/vtb",
        headers=auth_headers,
        json={
            "transactions": [
                {
                    "id": ext,
                    "date": "2025-06-12T10:00:00+00:00",
                    "amount": -100.0,
                    "merchant": "Тест",
                    "category": "Услуги",
                }
            ],
        },
    )
    assert r.status_code == 403
    assert "отключ" in r.json()["detail"].lower()


def test_vtb_ingest_works_after_parser_re_enabled(client, auth_headers) -> None:
    client.put("/api/v1/parsing/parser-status", json={"enabled": False})
    client.put("/api/v1/parsing/parser-status", json={"enabled": True})

    ext = f"enabled-{uuid.uuid4().hex[:8]}"
    r = client.post(
        "/api/v1/ingest/vtb",
        headers=auth_headers,
        json={
            "transactions": [
                {
                    "id": ext,
                    "date": "2025-06-12T10:00:00+00:00",
                    "amount": -50.0,
                    "merchant": "Тест",
                    "category": "Услуги",
                }
            ],
        },
    )
    assert r.status_code == 200
    assert r.json()["status"] == "success"
    assert r.json()["parsing_request_id"]


def test_backfill_skipped_when_parser_disabled(client, auth_headers) -> None:
    ext = f"backfill-{uuid.uuid4().hex[:8]}"
    client.put("/api/v1/parsing/parser-status", json={"enabled": True})
    r_ingest = client.post(
        "/api/v1/ingest/vtb",
        headers=auth_headers,
        json={
            "transactions": [
                {
                    "id": ext,
                    "date": "2025-06-12T10:00:00+00:00",
                    "amount": -10.0,
                    "merchant": "Тест",
                    "category": "Услуги",
                }
            ],
        },
    )
    assert r_ingest.status_code == 200
    req_id = r_ingest.json()["parsing_request_id"]
    assert req_id

    client.put("/api/v1/parsing/parser-status", json={"enabled": False})

    dsn = __import__("os").environ["DATABASE_URL"]
    from app.user_context import get_or_create_default_user_id

    user_id = get_or_create_default_user_id()
    with connect(dsn) as conn:
        conn.execute(
            "DELETE FROM public.parsing_requests WHERE user_id = %s",
            (user_id,),
        )
        conn.commit()

    r_list = client.get("/api/v1/parsing/requests")
    assert r_list.status_code == 200
    assert r_list.json()["requests"] == []
