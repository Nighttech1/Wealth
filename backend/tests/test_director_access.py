from fastapi.testclient import TestClient
from app.main import app


def test_owner_and_machine_access(monkeypatch):
    password = "test-password-twenty-or-more"
    monkeypatch.setenv("WEALTH_PRIVATE_API", "1")
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", password)
    monkeypatch.setenv("WEALTH_BOT_KEY", "x" * 32)
    client = TestClient(app, base_url="https://wealth.nighttech.ru")
    url = "/api/v1/director"
    assert client.get(url).status_code == 401
    assert client.get("/api/v1/sync/state").status_code == 401
    assert client.get(url, auth=("owner", "wrong")).status_code == 401
    token = {"Authorization": "Bearer " + "x" * 32}
    assert client.get(url, headers=token).status_code == 401
    assert client.post(url + "/message", headers=token, json={"text":"/help"}).status_code == 200
    assert client.get(url, auth=("owner", password)).status_code == 200
    assert client.get(url).status_code == 200
    assert client.post(url + "/message", headers={"Origin":"https://example.org"},
                       json={"text":"/help"}).status_code == 403


def test_missing_owner_password(monkeypatch):
    monkeypatch.delenv("WEALTH_OWNER_PASSWORD", raising=False)
    assert TestClient(app).get("/api/v1/director").status_code == 503
