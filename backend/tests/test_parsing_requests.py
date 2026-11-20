import uuid

from psycopg import connect

from app.user_context import get_or_create_default_user_id


def test_vtb_ingest_creates_parsing_request(client, auth_headers) -> None:
    ext = f"parse-{uuid.uuid4().hex[:8]}"
    r = client.post(
        "/api/v1/ingest/vtb",
        headers=auth_headers,
        json={
            "title": "втб онлайн 12.06.26 19-00",
            "transactions": [
                {
                    "id": ext,
                    "date": "2025-12-26",
                    "amount": 87609,
                    "category": "Другие зачисления",
                    "merchant": "АО МОСПРОЕКТ-4",
                },
                {
                    "id": f"{ext}-dup",
                    "date": "2025-12-25",
                    "amount": -50000,
                    "category": "Между счетами",
                    "merchant": "Алик Смбатович К.",
                },
            ],
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "success"
    assert body["inserted"] == 0
    assert body["parsing_request_id"]

    req_id = body["parsing_request_id"]
    r_detail = client.get(f"/api/v1/parsing/requests/{req_id}")
    assert r_detail.status_code == 200
    detail = r_detail.json()
    assert detail["title"] == "втб онлайн 12.06.26 19-00"
    assert detail["status"] == "pending"
    assert detail["summary"]["total"] == 2
    assert len(detail["items"]) == 2
    assert len(detail["cell_changes"]) >= 1


def test_parsing_request_approve_inserts_transactions(client, auth_headers) -> None:
    ext = f"appr-{uuid.uuid4().hex[:8]}"
    r_ingest = client.post(
        "/api/v1/ingest/vtb",
        headers=auth_headers,
        json={
            "transactions": [
                {
                    "id": ext,
                    "date": "2025-11-26",
                    "amount": -99,
                    "category": "Услуги",
                    "merchant": "Уведомления",
                }
            ],
        },
    )
    assert r_ingest.status_code == 200
    req_id = r_ingest.json()["parsing_request_id"]

    r_approve = client.post(f"/api/v1/parsing/requests/{req_id}/approve")
    assert r_approve.status_code == 200
    assert r_approve.json()["request"]["status"] == "approved"

    user_id = get_or_create_default_user_id()
    dsn = __import__("os").environ["DATABASE_URL"]
    with connect(dsn) as conn:
        tx = conn.execute(
            """
            SELECT category FROM public.transactions
            WHERE user_id = %s AND external_id = %s
            """,
            (user_id, f"vtb-{ext}"),
        ).fetchone()
        assert tx is not None


def test_parsing_requests_list(client) -> None:
    r = client.get("/api/v1/parsing/requests")
    assert r.status_code == 200
    assert "requests" in r.json()


def test_budget_month_mapping() -> None:
    from datetime import datetime

    from app.budget_month import date_to_budget_cell

    assert date_to_budget_cell(datetime(2025, 12, 26)) == (2025, 10, "Декабрь")
    assert date_to_budget_cell(datetime(2026, 1, 15)) == (2025, 11, "Январь")
