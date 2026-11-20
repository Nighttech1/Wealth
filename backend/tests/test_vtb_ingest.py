import uuid

import pytest
from psycopg import connect

from app.adapters.vtb_adapter import VtbAdapter
from app.bank_constants import UNMAPPED_CATEGORY
from app.services.ingest_service import count_transactions


def test_vtb_adapter_normalizes_tampermonkey_payload() -> None:
    adapter = VtbAdapter()
    txs = adapter.normalize(
        {
            "transactions": [
                {
                    "date": "12.06.2025 14:30:00",
                    "amount": "-1 500,50",
                    "merchant": "Пятёрочка",
                    "category": "Продукты",
                }
            ]
        }
    )
    assert len(txs) == 1
    assert txs[0].amount == -1500.50
    assert txs[0].category == "Продукты"
    assert txs[0].currency == "RUB"
    assert txs[0].external_id.startswith("vtb-")


def test_vtb_ingest_without_token_returns_401(client) -> None:
    r = client.post(
        "/api/v1/ingest/vtb",
        json={"transactions": []},
    )
    assert r.status_code == 401


def test_vtb_ingest_success_unmapped_category(
    client, db_user_id, auth_headers
) -> None:
    ext = f"vtb-test-{uuid.uuid4().hex[:8]}"
    payload = {
        "transactions": [
            {
                "id": ext,
                "date": "2025-06-12T10:00:00+00:00",
                "amount": -250.0,
                "merchant": "Кафе",
                "category": "Рестораны",
            }
        ],
    }
    r = client.post("/api/v1/ingest/vtb", headers=auth_headers, json=payload)
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "success"
    assert body["processed"] == 1
    assert body["inserted"] == 0
    assert body["parsing_request_id"]

    dsn = __import__("os").environ["DATABASE_URL"]
    from app.user_context import get_or_create_default_user_id

    user_id = get_or_create_default_user_id()
    with connect(dsn) as conn:
        mapping = conn.execute(
            """
            SELECT raw_bank_category, internal_budget_line_id
            FROM public.bank_category_mapping
            WHERE user_id = %s AND bank_key = 'vtb' AND raw_bank_category = %s
            """,
            (user_id, "Рестораны"),
        ).fetchone()
        assert mapping is not None
        assert mapping[0] == "Рестораны"
        assert mapping[1] is None

    r_approve = client.post(
        f"/api/v1/parsing/requests/{body['parsing_request_id']}/approve"
    )
    assert r_approve.status_code == 200

    with connect(dsn) as conn:
        tx = conn.execute(
            """
            SELECT category FROM public.transactions
            WHERE user_id = %s AND external_id = %s
            """,
            (user_id, f"vtb-{ext}"),
        ).fetchone()
        assert tx and tx[0] == "Неразмеченный расход"


def test_vtb_ingest_analytics_summary(client, auth_headers) -> None:
    ext = f"analytics-{uuid.uuid4().hex[:8]}"
    payload = {
        "transactions": [
            {
                "id": ext,
                "date": "2025-05-31",
                "amount": "-19 966 ₽",
                "category": "Кафе и рестораны",
                "merchant": "40 операций за Май",
                "period": "Май",
                "source_page": "analytics",
            }
        ],
    }
    r = client.post("/api/v1/ingest/vtb", headers=auth_headers, json=payload)
    assert r.status_code == 200
    req_id = r.json()["parsing_request_id"]
    assert r.json()["inserted"] == 0

    client.post(f"/api/v1/parsing/requests/{req_id}/approve")

    dsn = __import__("os").environ["DATABASE_URL"]
    from app.user_context import get_or_create_default_user_id

    user_id = get_or_create_default_user_id()
    with connect(dsn) as conn:
        tx = conn.execute(
            """
            SELECT amount, category FROM public.transactions
            WHERE user_id = %s AND external_id = %s
            """,
            (user_id, f"vtb-{ext}"),
        ).fetchone()
        assert tx is not None
        assert float(tx[0]) == -19966.0


def test_vtb_ingest_history_merchant(client, auth_headers) -> None:
    ext = f"hist-{uuid.uuid4().hex[:8]}"
    payload = {
        "transactions": [
            {
                "id": ext,
                "date": "2025-06-11",
                "amount": "-5 000 ₽",
                "merchant": "ПОРТО МИКОНОС_ЗБР",
                "category": "Кафе и рестораны",
                "source_page": "history",
            }
        ],
    }
    r = client.post("/api/v1/ingest/vtb", headers=auth_headers, json=payload)
    assert r.status_code == 200
    assert r.json()["parsing_request_id"]


def test_vtb_ingest_with_category_mapping(
    client, db_user_id, auth_headers
) -> None:
    dsn = __import__("os").environ["DATABASE_URL"]
    ext = f"vtb-mapped-{uuid.uuid4().hex[:8]}"

    from app.user_context import get_or_create_default_user_id

    user_id = get_or_create_default_user_id()
    with connect(dsn) as conn:
        conn.execute(
            """
            INSERT INTO public.bank_category_mapping
              (user_id, bank_key, raw_bank_category, internal_budget_line_id)
            VALUES (%s, 'vtb', 'Продукты', 'food')
            ON CONFLICT (user_id, bank_key, raw_bank_category)
            DO UPDATE SET internal_budget_line_id = EXCLUDED.internal_budget_line_id
            """,
            (user_id,),
        )
        conn.commit()

    payload = {
        "transactions": [
            {
                "id": ext,
                "date": "2025-06-12T11:00:00+00:00",
                "amount": -100.0,
                "category": "Продукты",
            }
        ],
    }
    r = client.post("/api/v1/ingest/vtb", headers=auth_headers, json=payload)
    assert r.status_code == 200
    req_id = r.json()["parsing_request_id"]

    client.post(f"/api/v1/parsing/requests/{req_id}/approve")

    with connect(dsn) as conn:
        tx = conn.execute(
            """
            SELECT category FROM public.transactions
            WHERE user_id = %s AND external_id = %s
            """,
            (user_id, f"vtb-{ext}"),
        ).fetchone()
        assert tx and tx[0] == "Хавчик"
        assert count_transactions(conn, user_id, f"vtb-{ext}") == 1
