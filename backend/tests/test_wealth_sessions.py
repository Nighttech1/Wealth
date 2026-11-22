import hashlib
import secrets
from app.director.sessions import authorize

def test_work_token_is_scoped(client, monkeypatch):
    monkeypatch.setenv("WEALTH_PRIVATE_API","1")
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD","internal-test-secret-long-enough")
    token=secrets.token_urlsafe(32)
    auth={"Authorization":"Bearer "+token}
    url="/api/v1/director/message"
    assert client.post(url,headers=auth,json={"text":"/help"}).status_code==401
    authorize(hashlib.sha256(token.encode()).hexdigest(),"director",15)
    assert client.post(url,headers=auth,json={"text":"/help"}).status_code==200
    assert client.get("/api/v1/session/check",headers=auth).status_code==401
    assert client.post("/api/v1/session/setup",headers=auth).status_code==403

def test_password_setup(client,monkeypatch):
    monkeypatch.setenv("WEALTH_PRIVATE_API","1")
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD","internal-test-secret-long-enough")
    monkeypatch.setenv("WEALTH_BOT_KEY","z"*50)
    r=client.post("/api/v1/session/setup", headers={"Authorization":"Bearer "+"z"*50})
    token=r.json()["reply"].split("#setup=")[1]
    data={"setup":token,"password":"new-password-example"}
    assert client.post("/api/v1/session/login",json=data).is_success
    assert client.post("/api/v1/session/login",json=data).status_code==403
    assert client.post("/api/v1/session/login",json={"password":"new-password-example"}).is_success
