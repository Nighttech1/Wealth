import uuid

import pytest
from fastapi.testclient import TestClient

from app.scenario_models import ScenarioCreate
from app.services.scenario_ai_parser import _heuristic_parse
from app.services.scenarios_service import create_scenario, delete_scenario, get_scenario


@pytest.fixture
def scenario_user_id(db_user_id):
    return db_user_id


def test_heuristic_parse_double_expenses() -> None:
    rules = _heuristic_parse("удвоить расходы с июня 2026")
    assert len(rules) >= 1
    assert rules[0]["target"] == "expenses"
    assert rules[0]["multiplier"] == 2.0
    assert rules[0].get("start_date", "").startswith("2026-06")


def test_scenario_crud(scenario_user_id) -> None:
    created = create_scenario(
        scenario_user_id,
        ScenarioCreate(
            name="Кризис",
            description="Тест",
            rules_payload=[
                {"target": "expenses", "multiplier": 2.0, "start_date": "2026-06-01"}
            ],
            is_active=True,
        ),
    )
    assert created.name == "Кризис"
    assert created.is_active is True
    loaded = get_scenario(scenario_user_id, created.id)
    assert loaded is not None
    assert len(loaded.rules_payload) == 1
    assert delete_scenario(scenario_user_id, created.id) is True


def test_scenarios_api_list_and_create(client: TestClient) -> None:
    r = client.get("/api/v1/scenarios")
    assert r.status_code == 200
    assert isinstance(r.json(), list)

    r = client.post(
        "/api/v1/scenarios",
        json={
            "name": "Тест API",
            "rules_payload": [{"target": "income", "multiplier": 1.1}],
            "is_active": False,
        },
    )
    assert r.status_code == 201, r.text
    sid = r.json()["id"]
    r = client.get(f"/api/v1/scenarios/{sid}")
    assert r.status_code == 200
    r = client.delete(f"/api/v1/scenarios/{sid}")
    assert r.status_code == 204


def test_parse_endpoint(client: TestClient) -> None:
    r = client.post(
        "/api/v1/scenarios/parse",
        json={"text": "удвоить расходы с июня"},
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["rules_payload"]
    assert data["source"] in ("heuristic", "heuristic_fallback", "llm")


def test_budget_with_scenario_changes_expense(client: TestClient) -> None:
    r = client.post(
        "/api/v1/scenarios",
        json={
            "name": "Дорого",
            "rules_payload": [
                {"target": "expenses", "multiplier": 3.0, "start_date": "2020-01-01"}
            ],
        },
    )
    assert r.status_code == 201
    sid = r.json()["id"]

    base = client.get("/api/v1/budget").json()
    scen = client.get(f"/api/v1/budget?scenario_id={sid}").json()
    assert scen["scenario_applied"] is True
    assert scen["expense_30d"] >= base["expense_30d"]
    assert len(scen["cashflow_forecast"]) > 0

    client.delete(f"/api/v1/scenarios/{sid}")


def test_compare_endpoint(client: TestClient) -> None:
    r1 = client.post(
        "/api/v1/scenarios",
        json={
            "name": "A",
            "rules_payload": [{"target": "expenses", "multiplier": 1.5}],
        },
    )
    r2 = client.post(
        "/api/v1/scenarios",
        json={
            "name": "B",
            "rules_payload": [{"target": "income", "multiplier": 1.2}],
        },
    )
    id1, id2 = r1.json()["id"], r2.json()["id"]
    r = client.get(f"/api/v1/scenarios/compare?ids={id1},{id2}")
    assert r.status_code == 200, r.text
    data = r.json()
    assert len(data["rows"]) >= 3
    assert data["rows"][0]["is_baseline"] is True
    for row in data["rows"]:
        assert len(row["horizons"]) == 3

    client.delete(f"/api/v1/scenarios/{id1}")
    client.delete(f"/api/v1/scenarios/{id2}")


def test_summary_endpoint(client: TestClient) -> None:
    r = client.post(
        "/api/v1/scenarios",
        json={
            "name": "Сводка",
            "rules_payload": [{"target": "expenses", "multiplier": 2.0}],
        },
    )
    sid = r.json()["id"]
    r = client.post(f"/api/v1/scenarios/{sid}/summary")
    assert r.status_code == 200, r.text
    bullets = r.json()["bullets"]
    assert len(bullets) == 3
    client.delete(f"/api/v1/scenarios/{sid}")


def test_portfolio_with_scenario_id(client: TestClient) -> None:
    r = client.post(
        "/api/v1/scenarios",
        json={
            "name": "Портфель x2",
            "rules_payload": [{"target": "assets", "multiplier": 2.0}],
        },
    )
    sid = r.json()["id"]
    base = client.get("/api/v1/assets/portfolio").json()
    scen = client.get(f"/api/v1/assets/portfolio?scenario_id={sid}").json()
    if base["net_worth"] > 0:
        assert scen["net_worth"] == base["net_worth"] * 2
    client.delete(f"/api/v1/scenarios/{sid}")


def test_assets_summary_scenario_id_param(client: TestClient) -> None:
    r = client.post(
        "/api/v1/scenarios",
        json={
            "name": "Активы x2",
            "rules_payload": [{"target": "assets", "multiplier": 2.0}],
        },
    )
    sid = r.json()["id"]
    base = client.get("/api/v1/assets/summary").json()
    scen = client.get(f"/api/v1/assets/summary?scenario_id={sid}").json()
    assert scen["scenario_applied"] is True
    if base["total_value"] > 0:
        assert scen["total_value"] == base["total_value"] * 2
    client.delete(f"/api/v1/scenarios/{sid}")
