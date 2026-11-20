import uuid

from psycopg import connect

from app.services.ingest_service import count_transactions


def test_ingest_without_token_returns_401(client) -> None:
    r = client.post(
        "/api/v1/ingest/sync",
        json={
            "source": "universal",
            "user_id": str(uuid.uuid4()),
            "raw_data": {"items": []},
        },
    )
    assert r.status_code == 401


def test_ingest_wrong_token_returns_401(client, db_user_id, auth_headers) -> None:
    r = client.post(
        "/api/v1/ingest/sync",
        headers={**auth_headers, "Authorization": "Bearer wrong"},
        json={
            "source": "universal",
            "user_id": str(db_user_id),
            "raw_data": {"items": []},
        },
    )
    assert r.status_code == 401


def test_ingest_success_writes_raw_lake_and_transactions(
    client, db_user_id, auth_headers
) -> None:
    ext = f"ingest-{uuid.uuid4().hex[:8]}"
    payload = {
        "source": "universal",
        "user_id": str(db_user_id),
        "raw_data": {
            "items": [
                {
                    "id": ext,
                    "amount": -99.99,
                    "currency": "RUB",
                    "category": "test",
                    "occurred_at": "2025-05-13T15:00:00+00:00",
                }
            ]
        },
    }
    r = client.post("/api/v1/ingest/sync", headers=auth_headers, json=payload)
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "success"
    assert body["processed"] == 1
    assert body["inserted"] == 1
    assert body["raw_lake_id"]

    dsn = __import__("os").environ["DATABASE_URL"]
    with connect(dsn) as conn:
        lake = conn.execute(
            "SELECT COUNT(*) FROM public.raw_data_lake WHERE user_id = %s AND source = %s",
            (db_user_id, "universal"),
        ).fetchone()
        assert lake and lake[0] >= 1
        assert count_transactions(conn, db_user_id, ext) == 1


def test_ingest_deduplication(client, db_user_id, auth_headers) -> None:
    ext = f"dup-{uuid.uuid4().hex[:8]}"
    payload = {
        "source": "universal",
        "user_id": str(db_user_id),
        "raw_data": {
            "items": [
                {
                    "id": ext,
                    "amount": 10,
                    "currency": "RUB",
                    "occurred_at": "2025-05-13T16:00:00+00:00",
                }
            ]
        },
    }
    r1 = client.post("/api/v1/ingest/sync", headers=auth_headers, json=payload)
    r2 = client.post("/api/v1/ingest/sync", headers=auth_headers, json=payload)
    assert r1.status_code == 200 and r2.status_code == 200
    assert r1.json()["inserted"] == 1
    assert r2.json()["inserted"] == 0

    dsn = __import__("os").environ["DATABASE_URL"]
    with connect(dsn) as conn:
        assert count_transactions(conn, db_user_id, ext) == 1


def test_ingest_unknown_source_returns_error(client, db_user_id, auth_headers) -> None:
    r = client.post(
        "/api/v1/ingest/sync",
        headers=auth_headers,
        json={
            "source": "unknown_bank_xyz",
            "user_id": str(db_user_id),
            "raw_data": {"items": []},
        },
    )
    assert r.status_code == 200
    assert r.json()["status"] == "error"
    assert "Unknown source" in (r.json().get("message") or "")
