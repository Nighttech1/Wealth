from uuid import uuid4
import re
import pytest
from app.director import router as director
from app.routers import parsing_router

def test_write_read_edit_and_approve_once(client, db_user_id, monkeypatch):
    monkeypatch.setenv("WEALTH_PRIVATE_API", "1")
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", "test-password-twenty-or-more")
    monkeypatch.setenv("WEALTH_BOT_KEY", "x" * 32)
    for module in (director, parsing_router):
        monkeypatch.setattr(module, "get_or_create_default_user_id", lambda: db_user_id)
    bot = {"Authorization": "Bearer " + "x" * 32}
    auth = ("owner", "test-password-twenty-or-more")
    url = "/api/v1/director/message"
    body = {"text": "Расход 350 2026-11-22 кофе", "event_id": str(uuid4())}
    response = client.post(url, headers=bot, json=body)
    assert response.is_success, response.text
    rid = re.search(r"[a-f0-9-]{36}", response.json()["reply"])[0]
    assert rid in client.post(url, headers=bot, json=body).json()["reply"]
    assert rid in client.post(url, auth=auth, json={"text":"Заявки"}).json()["reply"]
    assert client.post(url, auth=auth, json={"text":f"Перенос {rid} 2026-11-21"}).is_success
    target = "/api/v1/parsing/requests/" + rid
    details = client.get(target, auth=auth).json()
    assert len(details["items"]) == 1
    assert details["items"][0]["amount"] == -350
    assert client.post(target + "/approve", auth=auth).json()["cell_changes"][0]["delta"] == 350
    assert client.post(target + "/approve", auth=auth).status_code == 400
    assert client.post(url, headers=bot, json={"text":f"Перенос {rid} 2026-11-20"}).status_code == 409


def test_chat_confirmation_is_atomic_and_single_use(client, db_user_id, monkeypatch):
    from app.db import db_connection
    import json
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", "test-password-twenty-or-more")
    monkeypatch.setattr(director, "get_or_create_default_user_id", lambda: db_user_id)
    def send(text):
        return client.post("/api/v1/director/message", auth=("owner", "test-password-twenty-or-more"), json={"text":text})
    rid = re.search(r"[a-f0-9-]{36}", send("Расход 35.50 2026-11-22 тест").json()["reply"])[0]
    old = send("Просмотр " + rid).json()["reply"].split("провести: ")[1]
    assert send("Перенос " + rid + " 2026-11-21").is_success
    assert send(old).status_code == 409
    command = send("Просмотр " + rid).json()["reply"].split("провести: ")[1]
    assert send(command).status_code == 409
    budget = {"rowsByYear":{"2026":[{"kind":"line", "id":"exp-unmapped", "indent":1, "months":[None]*12}]}}
    with db_connection() as conn:
        state = {"keys":{"finance-budget-store":json.dumps(budget)}}
        conn.execute("INSERT INTO public.user_app_state(user_id,state) VALUES(%s,%s::jsonb)", (db_user_id,json.dumps(state)))
    assert send(command).is_success
    assert "уже проведена" in send(command).json()["reply"]
    with db_connection() as conn:
        state = conn.execute("SELECT state FROM public.user_app_state WHERE user_id=%s", (db_user_id,)).fetchone()[0]
        assert json.loads(state["keys"]["finance-budget-store"])["rowsByYear"]["2026"][0]["months"][9] == 35.5


def test_owner_can_remember_and_revoke_browser(client, db_user_id, monkeypatch):
    from fastapi.testclient import TestClient
    from app.db import db_connection
    from app.director.sessions import digest
    from app.main import app

    monkeypatch.setenv("WEALTH_PRIVATE_API", "1")
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", "test-password-twenty-or-more")
    monkeypatch.setenv("WEALTH_BOT_KEY", "x" * 32)
    bot = {"Authorization": "Bearer " + "x" * 32}
    root = "/api/v1/session"
    with TestClient(app, base_url="https://wealth.nighttech.ru") as browser:
        assert browser.post(root + "/ticket").status_code == 403
        assert browser.get(root + "/check").status_code == 401
        def issue():
            response = browser.post(root + "/ticket", headers=bot)
            assert response.is_success
            return response.json()["reply"].split("#ticket=")[1]
        expired = issue()
        with db_connection() as conn:
            conn.execute("UPDATE wealth_sessions SET expires_at=now() WHERE digest=%s", (digest(expired),))
        assert browser.post(root + "/redeem", json={"token": expired}).status_code == 403
        token = issue()
        assert browser.post(root + "/login", json={"setup": token, "password": "test-password-twenty"}).status_code == 403
        response = browser.post(root + "/redeem", json={"token": token})
        assert response.is_success and "Max-Age=31536000" in response.headers["set-cookie"]
        assert browser.post(root + "/redeem", json={"token": token}).status_code == 403
        assert browser.get(root + "/check").is_success
        assert browser.post(root + "/refresh").json()["remembered"]
        assert browser.post(root + "/lock").status_code == 403
        assert browser.post(root + "/lock", headers=bot).is_success
        assert browser.get(root + "/check").status_code == 401
