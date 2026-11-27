from uuid import uuid4

from app.director import sms


def test_shared_budget_catalog_and_sms_facts(client, db_user_id, monkeypatch):
    base = "/api/v1/director/sms"
    categories = base + "/categories"
    password = "a-private-test-password"
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", password)
    monkeypatch.setattr(sms, "get_or_create_default_user_id", lambda: db_user_id)
    owner = ("owner", password)
    assert client.get(categories).status_code == 401
    custom = {"id": "line-1795413000123-4mxfa", "flow": "expense", "title": "Книги"}
    assert client.post(categories, json=custom).status_code == 401
    assert client.post(categories, json=custom, auth=owner).json() == custom
    assert client.post(categories, json={"title": "кНИГИ", "flow": "expense"}, auth=owner).status_code == 409
    income = client.post(categories, json={"title": "Премия", "flow": "income"}, auth=owner).json()
    assert income["id"] and income["flow"] == "income"
    assert client.get(categories, auth=owner).json()["categories"].count(custom) == 1

    pair = client.post(base + "/code", auth=owner).json()["reply"].split()[-1]
    token = client.post(base + "/pair", json={"code": pair}).json()["token"]
    phone = {"Authorization": "Bearer " + token}
    assert client.post(categories, json=custom, headers=phone).status_code == 401

    def event(amount, line=None, when="2026-11-30T20:59:59Z"):
        body = {"event_id": str(uuid4()), "bank": "vtb", "kopecks": amount,
                "received_at": when, "category": line}
        assert client.post(base + "/events", json=body, headers=phone).is_success
        return body

    def assign(body, line):
        return client.put(base + "/events/" + body["event_id"] + "/category",
                          auth=owner, json={"line_id": line})

    def fact(month="2026-11"):
        response = client.get(base + "/budget-fact", params={"month": month}, auth=owner)
        assert response.is_success
        return {(row["category"], row["incoming"]): (row["kopecks"], row["count"], row["name"])
                for row in response.json()["items"]}

    def recent(**params):
        response = client.get(base + "/recent", params=params, auth=owner)
        assert response.is_success
        return {row["id"] for row in response.json()["items"]}

    purchase = event(-8575, "food")
    assert client.put(categories + "/food", json={"title": "Продукты"}, auth=owner).json()["id"] == "food"
    assert fact()[("food", False)] == (8575, 1, "Продукты")
    assert assign(purchase, income["id"]).status_code == 422
    assert assign(purchase, custom["id"]).is_success
    assert client.post(base + "/events", json=purchase, headers=phone).is_success
    assert client.put(categories + "/" + custom["id"], json={"title":"Учебники"}, auth=owner).json()["id"] == custom["id"]
    assert recent(q="УЧЕБН") == recent(category=custom["id"]) == {purchase["event_id"]}
    assert recent(q="Книги") == set()

    unassigned = event(-250)
    explicit = event(-350)
    assert assign(explicit, "exp-unmapped").is_success
    receipt = event(12300)
    assert assign(receipt, income["id"]).is_success
    event(-10000, "own-transfer")
    event(10000, "own-transfer")
    december = event(100, when="2026-11-30T21:00:00Z")
    assert client.put(categories + "/exp-unmapped", json={"title": "Прочие расходы"}, auth=owner).is_success
    assert recent(category="exp-unmapped") == recent(q="прочие расходы") == {explicit["event_id"], unassigned["event_id"]}
    assert recent(category="inc-unmapped") == {december["event_id"]}
    assert fact() == {
        (custom["id"], False): (8575, 1, "Учебники"),
        (None, False): (250, 1, "Прочие расходы"),
        ("exp-unmapped", False): (350, 1, "Прочие расходы"),
        (income["id"], True): (12300, 1, "Премия"),
    }
    assert fact("2026-12")[(None, True)][:2] == (100, 1)
    monkeypatch.setattr(sms, "get_or_create_default_user_id", uuid4)
    other = {row["id"]: row["title"] for row in client.get(categories, auth=owner).json()["categories"]}
    assert custom["id"] not in other and other["food"] == "Хавчик"


def test_statement_mapping_uses_same_owner_catalog(client, db_user_id, monkeypatch):
    from datetime import datetime, timezone
    from app.db import db_connection
    from app.models import TransactionModel
    from app.parsing_requests import approve_request, create_request_from_transactions
    from app.routers import settings_router

    password = "a-private-test-password"
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", password)
    for module in (sms, settings_router):
        monkeypatch.setattr(module, "get_or_create_default_user_id", lambda: db_user_id)
    owner = ("owner", password)
    categories = "/api/v1/director/sms/categories"
    cat = client.post(categories, json={"title": "Книги", "flow": "expense"}, auth=owner).json()
    mappings = "/api/v1/settings/category-mappings"
    assert client.post(mappings, auth=owner, json={"bank_key": "vtb",
        "raw_bank_category": "Книжный", "internal_budget_line_id": cat["id"]}).is_success
    assert cat in client.get(mappings, params={"bank": "vtb"}, auth=owner).json()["budget_categories"]
    dt = datetime(2026, 11, 5, tzinfo=timezone.utc)
    transactions = [TransactionModel(external_id=str(uuid4()), amount=amount, currency="RUB",
                    occurred_at=dt, category="Книжный") for amount in (-35, 40)]
    with db_connection() as conn:
        request_id = create_request_from_transactions(
            conn, db_user_id, source="vtb", title="Контрольная выписка", raw_lake_id=None,
            bank_key="vtb", transactions=transactions, raw_items=[],
        )
    assert client.put(categories + "/" + cat["id"], json={"title": "Литература"}, auth=owner).is_success
    latest = client.get(mappings, params={"bank": "vtb"}, auth=owner).json()["mappings"]
    assert latest[0]["internal_budget_line_title"] == "Литература"
    with db_connection() as conn:
        _, changes = approve_request(conn, db_user_id, request_id)
        assert {(c.budget_line_id, c.budget_line_label, c.delta) for c in changes} == {
            (cat["id"], "Литература", 35), ("inc-unmapped", "Неразмеченный доход", 40),
        }


def test_saved_sms_rule_routes_future_and_replayed_purchases(client, db_user_id, monkeypatch):
    from app.routers import settings_router

    password = "a-private-test-password"
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", password)
    for module in (sms, settings_router):
        monkeypatch.setattr(module, "get_or_create_default_user_id", lambda: db_user_id)
    owner = ("owner", password)
    base = "/api/v1/director/sms"
    category = client.post(base + "/categories", auth=owner, json={
        "title": "Покупки для дома", "flow": "expense", "parent_id": "food",
    }).json()["id"]
    code = client.post(base + "/code", auth=owner).json()["reply"].split()[-1]
    token = client.post(base + "/pair", json={"code": code}).json()["token"]
    phone = {"Authorization": "Bearer " + token}
    body = {"event_id": str(uuid4()), "bank": "tbank", "kopecks": -35000,
            "category": "food", "received_at": "2026-11-20T12:00:00Z"}
    assert client.post(base + "/events", json=body, headers=phone).is_success
    mapping_api = "/api/v1/settings/category-mappings"
    rules = client.get(mapping_api, params={"bank": "tbank"}, auth=owner).json()["mappings"]
    raw = next(r["raw_bank_category"] for r in rules if r["internal_budget_line_id"] == "food")
    assert next(r for r in rules if r["raw_bank_category"] == raw)["source_flow"] == "expense"
    # A later invalid row must roll back the earlier valid change as well.
    assert client.put(mapping_api, auth=owner, json={"bank_key": "tbank", "changes": {
        raw: category, "Я": "missing-line",
    }}).status_code == 400
    unchanged = client.get(mapping_api, params={"bank": "tbank"}, auth=owner).json()["mappings"]
    assert next(r for r in unchanged if r["raw_bank_category"] == raw)["internal_budget_line_id"] == "food"
    assert client.put(mapping_api, auth=owner, json={"bank_key": "tbank", "changes": {
        raw: category,
    }}).is_success
    second = dict(body, event_id=str(uuid4()), kopecks=-7500)
    for message in (second, body, second):
        assert client.post(base + "/events", json=message, headers=phone).is_success
    facts = client.get(base + "/budget-fact", params={"month": "2026-11"}, auth=owner).json()["items"]
    assert [(r["category"],r["kopecks"],r["count"]) for r in facts] == [(category,42500,2)]
