import uuid

from psycopg import connect

from app.bank_constants import UNMAPPED_CATEGORY


def test_get_category_mappings_empty(client) -> None:
    r = client.get("/api/v1/settings/category-mappings?bank=vtb")
    assert r.status_code == 200
    body = r.json()
    assert body["bank_key"] == "vtb"
    assert isinstance(body["mappings"], list)
    assert isinstance(body["budget_categories"], list)
    assert len(body["budget_categories"]) >= 5
    flows = {c["flow"] for c in body["budget_categories"]}
    assert "income" in flows and "expense" in flows


def test_get_category_mappings_unknown_bank(client) -> None:
    r = client.get("/api/v1/settings/category-mappings?bank=unknown")
    assert r.status_code == 400


def test_save_and_list_budget_category_mapping(client) -> None:
    r_post = client.post(
        "/api/v1/settings/category-mappings",
        json={
            "bank_key": "vtb",
            "raw_bank_category": "Транспорт",
            "internal_budget_line_id": "transport",
        },
    )
    assert r_post.status_code == 200
    assert r_post.json()["internal_budget_line_id"] == "transport"

    r_get = client.get("/api/v1/settings/category-mappings?bank=vtb")
    assert r_get.status_code == 200
    mapping = next(
        m for m in r_get.json()["mappings"] if m["raw_bank_category"] == "Транспорт"
    )
    assert mapping["internal_budget_line_title"] == "Транспорт"


def test_vtb_ingest_then_budget_mapping_updates_category(client, auth_headers) -> None:
    ext = f"vtb-map-{uuid.uuid4().hex[:8]}"
    r_ingest = client.post(
        "/api/v1/ingest/vtb",
        headers=auth_headers,
        json={
            "transactions": [
                {
                    "id": ext,
                    "date": "2025-06-12T15:00:00+00:00",
                    "amount": -80,
                    "category": "Супермаркеты",
                }
            ],
        },
    )
    assert r_ingest.status_code == 200

    r_save = client.post(
        "/api/v1/settings/category-mappings",
        json={
            "bank_key": "vtb",
            "raw_bank_category": "Супермаркеты",
            "internal_budget_line_id": "food",
        },
    )
    assert r_save.status_code == 200

    r_ingest2 = client.post(
        "/api/v1/ingest/vtb",
        headers=auth_headers,
        json={
            "transactions": [
                {
                    "id": f"{ext}-2",
                    "date": "2025-06-12T16:00:00+00:00",
                    "amount": -90,
                    "category": "Супермаркеты",
                }
            ],
        },
    )
    assert r_ingest2.status_code == 200
    req_id = r_ingest2.json()["parsing_request_id"]
    r_approve = client.post(f"/api/v1/parsing/requests/{req_id}/approve")
    assert r_approve.status_code == 200

    dsn = __import__("os").environ["DATABASE_URL"]
    from app.user_context import get_or_create_default_user_id

    user_id = get_or_create_default_user_id()
    with connect(dsn) as conn:
        tx = conn.execute(
            """
            SELECT category FROM public.transactions
            WHERE user_id = %s AND external_id = %s
            """,
            (user_id, f"vtb-{ext}-2"),
        ).fetchone()
        assert tx is not None
        assert tx[0] == "Хавчик"
        assert tx[0] != UNMAPPED_CATEGORY
