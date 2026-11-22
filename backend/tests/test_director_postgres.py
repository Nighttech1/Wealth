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
