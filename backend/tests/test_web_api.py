import uuid

import pytest
from fastapi.testclient import TestClient


def test_assets_summary_without_auth(client: TestClient) -> None:
    r = client.get("/api/v1/assets/summary")
    assert r.status_code == 200, r.text
    data = r.json()
    assert "total_assets" in data
    assert "total_value" in data
    assert "by_kind" in data


def test_assets_categories_catalog(client: TestClient) -> None:
    r = client.get("/api/v1/assets/categories")
    assert r.status_code == 200, r.text
    slugs = {c["slug"] for c in r.json()["categories"]}
    assert "liquidity" in slugs
    assert "investments" in slugs
    assert "real_estate" in slugs
    assert "transport" in slugs


def test_portfolio_structure_without_auth(client: TestClient) -> None:
    r = client.get("/api/v1/assets/portfolio")
    assert r.status_code == 200, r.text
    data = r.json()
    assert "net_worth" in data
    assert "categories" in data
    assert isinstance(data["categories"], list)


def test_budget_without_auth(client: TestClient) -> None:
    r = client.get("/api/v1/budget")
    assert r.status_code == 200
    data = r.json()
    assert "income_30d" in data
    assert "expense_30d" in data
    assert "balance_30d" in data


def test_investments_without_auth(client: TestClient) -> None:
    r = client.get("/api/v1/investments")
    assert r.status_code == 200
    data = r.json()
    assert "items" in data
    assert "total_value" in data


def test_login_still_available(client: TestClient) -> None:
    email = f"new_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post("/api/v1/auth/login", json={"email": email})
    assert r.status_code == 200
    assert r.json()["access_token"]
