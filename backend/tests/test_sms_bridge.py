from uuid import uuid4
from app.director import sms

BASE = "/api/v1/director/sms"


def test_device_lifecycle(client, monkeypatch, db_user_id):
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", "a-private-test-password")
    monkeypatch.setattr(sms, "get_or_create_default_user_id", lambda: db_user_id)
    owner = ("owner", "a-private-test-password")
    assert client.post(BASE+"/code").status_code == 401
    code = client.post(BASE+"/code", auth=owner).json()["reply"].split()[-1]
    res = client.post(BASE+"/pair", json={"code":code})
    token = res.json()["token"]
    assert client.post(BASE+"/pair", json={"code":code}).status_code == 403
    headers = {"Authorization":"Bearer "+token}
    data = {"bank":"vtb","received_at":"2026-11-22T16:15:59Z","event_id":str(uuid4()),"kopecks":-45050}
    assert client.post(BASE+"/events", json=data).status_code == 401
    assert client.get(BASE+"/recent", headers=headers).status_code == 401
    for _ in range(2):
        assert client.post(BASE+"/events", json=data, headers=headers).is_success
    receipt = client.get(BASE+"/recent", auth=owner).json()["reply"]
    assert receipt.count("450.50") == 1
    assert client.post(BASE+"/events", json=dict(data, body="raw"), headers=headers).status_code == 422
    assert client.post(BASE+"/revoke", auth=owner).is_success
    assert client.post(BASE+"/events", json=data, headers=headers).status_code == 401
