import os

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("OPENAI_API_KEY", "")
    return TestClient(app)


def test_ai_proxy_without_key_returns_503(client: TestClient) -> None:
    r = client.post(
        "/api/v1/ai/chat/completions",
        json={"model": "gpt-4o-mini", "messages": [{"role": "user", "content": "hi"}]},
    )
    assert r.status_code == 503
    assert "API-ключ" in r.json()["detail"]


def test_ai_proxy_accepts_key_from_authorization_header(client: TestClient) -> None:
    """Без OPENAI_API_KEY в env ключ может прийти из браузера (Настройки → ИИ)."""
    r = client.post(
        "/api/v1/ai/chat/completions",
        headers={"Authorization": "Bearer sk-test-from-browser"},
        json={"model": "gpt-4o-mini", "messages": [{"role": "user", "content": "hi"}]},
    )
    assert r.status_code != 503
