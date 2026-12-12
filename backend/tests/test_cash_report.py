from fastapi.testclient import TestClient

from app.director.cash_report import cash_report


def broker(name="Машина", *, iis=False, revision="v1"):
    return {"id": "broker:fixture", "name": name, "origin": "broker", "amount": 100000,
            "purpose": "mortgage" if iis else "car",
            "account_type": "ACCOUNT_TYPE_TINKOFF_IIS" if iis else "ACCOUNT_TYPE_TINKOFF",
            "positions": [{"name": "Фонд", "quantity": "100", "kind": "etf"}],
            "cash_availability": {
                "revision": revision, "observed_at": "2026-12-12T12:00:00Z",
                "buy": {"status": "ok", "kopecks": 800000},
                "withdraw": {"status": "restricted", "kopecks": 0, "reason": "ИИС"}
                            if iis else {"status": "ok", "kopecks": 650000},
                "withdraw_tax_status": "not_confirmed", "plan_reserved_kopecks": 100000,
                "for_new_plan_kopecks": 700000, "unassigned_plan_kopecks": 65000,
                "purpose_label": "ИИС · ипотека 2031" if iis else "Машина 2027"}}


def test_cash_report_separates_plan_bank_and_iis():
    bank = {"origin": "vtb", "name": "Банк", "cash_availability": {
        "bank_balance_kopecks": 1234567, "bank_status": "ok", "observed_at": "2026-12-12T09:00:00Z"}}
    hidden = dict(broker("Пропущенный"), asset_id="@skip")
    result = cash_report([broker(), broker("ИИС", iis=True), bank, hidden])
    assert len(result["items"]) == 3
    assert result["items"][0]["amount"] == 100000
    assert result["items"][0]["positions"][0]["name"] == "Фонд"
    assert result["totals"]["for_new_plan"]["kopecks"] == 1400000
    assert result["totals"]["withdraw"] == {"kopecks": 650000, "covered": 1, "eligible": 1,
                                            "missing": [], "revision": "v1", "mixed_revisions": False}
    assert result["unassigned_plan_kopecks"] == 65000
    assert result["reply"].count("650,00 ₽") == 1
    assert "15:00:00 МСК" in result["reply"]
    assert "12 345,67 ₽" in result["reply"]
    assert "Не распределено" in result["reply"]
    assert "Пропущенный" not in result["reply"]
    assert "broker:fixture" not in result["reply"]


def test_report_gaps_and_mixed_revisions():
    account = broker()
    other = broker("Подушка", revision="v2")
    result = cash_report([account, other])
    assert result["totals"]["for_new_plan"]["mixed_revisions"]
    assert result["totals"]["for_new_plan"]["kopecks"] is None
    assert "разные ревизии" in result["reply"]
    other["cash_availability"]["withdraw"] = {
        "status": "error", "kopecks": None, "reason": "Ошибка брокера",
        "last_success": {"kopecks": 35000, "observed_at": "2026-12-12T08:00:00Z"}}
    result = cash_report([account, other])
    assert result["totals"]["withdraw"]["kopecks"] == 650000
    assert result["totals"]["withdraw"]["missing"] == ["Подушка"]
    assert "ранее 350,00 ₽ на 12.12.2026 11:00:00 МСК" in result["reply"]
    assert cash_report([other])["totals"]["withdraw"]["kopecks"] is None
    assert cash_report([])["totals"]["for_new_plan"]["kopecks"] is None


def test_director_work_session_reads_cash_without_balance_route_access(monkeypatch):
    from app.main import app
    from app.director import access, cash_snapshot, router, sessions
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", "test-password-at-least-20")
    monkeypatch.setenv("WEALTH_PRIVATE_API", "1")

    def read(*, with_revision):
        assert with_revision
        return ("revision", {"items": [broker()]})

    def valid(token, purpose):
        return token == "fixture" and purpose == "director"

    monkeypatch.setattr(router, "balances", read)
    monkeypatch.setattr(access, "valid", valid)
    monkeypatch.setattr(sessions, "valid", valid)
    client = TestClient(app, base_url="https://wealth.nighttech.ru")
    endpoint = "/api/v1/director"
    request = {"text": "Свободные рубли"}
    assert client.post(endpoint + "/message", json=request).status_code == 401
    client.cookies.set(sessions.COOKIE, "fixture")
    assert client.get(endpoint + "/tinvest/balances").status_code == 401
    assert '<html lang="ru" data-work="true">' in client.get(endpoint).text
    response = client.post(endpoint + "/message", json=request)
    assert response.status_code == 200
    assert response.json()["items"][0]["cash_availability"]["buy"]["kopecks"] == 800000
    assert "Свободные рубли" in client.post(endpoint + "/message", json={"text": "/help"}).json()["reply"]
    monkeypatch.setattr(router, "get_or_create_default_user_id", lambda: "owner")
    monkeypatch.setattr(cash_snapshot, "request_refresh", lambda user: {"queued": user == "owner"})
    refresh = client.post(endpoint + "/message", json={"text": "Обновить свободные рубли"})
    assert refresh.json()["queued"] is True
