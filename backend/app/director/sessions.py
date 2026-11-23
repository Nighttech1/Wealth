"""Short-lived scoped sessions. Only a digest is authorized through GitHub."""
import hashlib
import hmac
import os
import re
import secrets
import sys

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, Field
from app.db import db_connection

router = APIRouter(prefix="/api/v1/session")
COOKIE = "__Host-wealth-session"
REMEMBER_MINUTES = 365 * 24 * 60


def digest(secret):
    return hashlib.sha256(secret.encode("ascii")).hexdigest()


def authorize(proof, purpose, minutes):
    if not re.fullmatch("[0-9a-f]{64}", proof):
        raise ValueError("Invalid session digest")
    with db_connection() as conn:
        conn.execute("DELETE FROM wealth_sessions WHERE expires_at<=now()")
        conn.execute("""INSERT INTO wealth_sessions VALUES (%s,%s,now()+%s*interval '1 minute')
                     ON CONFLICT DO NOTHING""", (proof,purpose,minutes))


def valid(token, purpose):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{40,100}", token):
        return False
    with db_connection() as conn:
        return bool(conn.execute("""SELECT 1 FROM wealth_sessions WHERE digest=%s AND purpose=%s
                            AND expires_at>now()""", (digest(token),purpose)).fetchone())


def cookie(response, token, minutes):
    response.set_cookie(COOKIE,token,max_age=60*minutes,secure=True,httponly=True,samesite="strict",path="/")
    response.headers["Cache-Control"]="no-store"
    return response


class Login(BaseModel):
    password: str = Field(min_length=12,max_length=256)
    setup: str = Field(default="",max_length=100)


def derive(password,salt):
    return hashlib.scrypt(password.encode(),salt=salt,n=16384,r=8,p=1,dklen=32)


@router.post("/login")
def login(body: Login):
    with db_connection() as conn:
        if body.setup:
            if not re.fullmatch(r"[a-zA-Z0-9_-]{40,100}",body.setup):
                raise HTTPException(403,"Запросите новую ссылку")
            row=conn.execute("""DELETE FROM wealth_sessions WHERE digest=%s AND purpose='setup'
                                 AND expires_at>now() RETURNING digest""",(digest(body.setup),)).fetchone()
            if not row:
                raise HTTPException(403,"Ссылка истекла")
            salt=secrets.token_bytes(16)
            conn.execute("""INSERT INTO wealth_login VALUES(true,%s,%s) ON CONFLICT(singleton)
                            DO UPDATE SET salt=excluded.salt,verifier=excluded.verifier""",
                         (salt,derive(body.password,salt)))
            conn.execute("DELETE FROM wealth_sessions WHERE purpose IN ('browser','setup','ticket')")
        else:
            row=conn.execute("SELECT salt,verifier FROM wealth_login WHERE singleton").fetchone()
            if not row or not hmac.compare_digest(derive(body.password,bytes(row[0])),bytes(row[1])):
                raise HTTPException(403,"Проверьте пароль")
    token=secrets.token_urlsafe(32)
    authorize(digest(token),"browser",720)
    return cookie(JSONResponse({"ok":True}),token,720)


@router.get("/login",response_class=HTMLResponse)
def form():
    return HTMLResponse("""<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Вход · Wealth</title>
<style>body{font:18px system-ui;background:#101923;color:#e5edf5;max-width:26em;margin:12vh auto;padding:1em}input,button{font:inherit;padding:.6em}</style>
<h1>Wealth</h1><form><label id="label" for="pw">Пароль владельца</label><p><input type="password" id="pw" minlength="12" maxlength="256" required></p><button>Войти</button></form><p id="telegram"><a style="color:#8ee1c6" href="https://t.me/bucksnightbot?start=login">Войти через Telegram</a></p><p id="msg" role="status"></p>
<script>const params=new URLSearchParams(location.hash.slice(1));const setup=params.get('setup')||'';
const ticket=params.get('ticket');
if(ticket){
  history.replaceState(null,'',location.pathname);
  document.querySelector('form').hidden=true;
  document.getElementById('telegram').hidden=true;
  const msg=document.getElementById('msg');
  msg.textContent='Открываем Wealth…';
  fetch('/api/v1/session/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:ticket})})
    .then(r=>{if(r.ok){location.replace('/');return}msg.textContent='Ссылка истекла или уже использована. Запросите новую в Telegram.';document.getElementById('telegram').hidden=false})
    .catch(()=>{msg.textContent='Не удалось соединиться с Wealth. Запросите новую ссылку.';document.getElementById('telegram').hidden=false});
}
if(setup){history.replaceState(null,'',location.pathname);label.textContent='Задайте пароль от 12 символов';document.querySelector('button').textContent='Сохранить пароль'}
document.querySelector('form').onsubmit=async e=>{e.preventDefault();try{const r=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pw.value,setup})});if(r.ok)location.replace('/');else msg.textContent='Проверьте пароль или запросите новую ссылку в Telegram.'}catch{msg.textContent='Нет связи с Wealth'}};</script></html>""",headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer"})


@router.get("/work")
def work(request: Request):
    # The cookie is scoped by server-side purpose; anonymous visitors cannot approve a digest.
    token=request.cookies.get(COOKIE,"")
    if valid(token,"director"):
        from fastapi.responses import RedirectResponse
        return RedirectResponse("/api/v1/director",status_code=303)
    token=secrets.token_urlsafe(32)
    response=HTMLResponse("<html lang=ru><meta charset=utf-8><title>Сессия директора</title><h1>Сессия директора</h1>"
                          "<p>Отпечаток для авторизации через приватный репозиторий Wealth:</p><code>"+
                          digest(token)+"</code><p><a href='/api/v1/director'>Открыть директора после подтверждения</a></p></html>")
    return cookie(response,token,15)


@router.get("/check")
def check():
    return {"ok":True}


def require_owner_bot(request: Request):
    expected=os.environ.get("WEALTH_BOT_KEY","")
    if len(expected)<32 or not hmac.compare_digest(("Bearer "+expected).encode(),request.headers.get("authorization","").encode()):
        raise HTTPException(403,"Требуется бот владельца")


@router.post("/setup")
def setup(request: Request):
    require_owner_bot(request)
    token=secrets.token_urlsafe(32)
    authorize(digest(token),"setup",10)
    return {"reply":"Задать пароль Wealth (10 минут): https://wealth.nighttech.ru/api/v1/session/login#setup="+token}


class Ticket(BaseModel):
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


@router.post("/ticket")
def issue_ticket(request: Request):
    require_owner_bot(request)
    token = secrets.token_urlsafe(32)
    authorize(digest(token), "ticket", 10)
    return JSONResponse({"reply": "Открыть Wealth без пароля (одноразовая ссылка на 10 минут): "
                         "https://wealth.nighttech.ru/api/v1/session/login#ticket=" + token},
                        headers={"Cache-Control": "no-store"})


@router.post("/redeem")
def redeem(body: Ticket):
    browser = secrets.token_urlsafe(32)
    with db_connection() as conn:
        used = conn.execute("""DELETE FROM wealth_sessions WHERE digest=%s AND purpose='ticket'
                               AND expires_at>now() RETURNING digest""", (digest(body.token),)).fetchone()
        if not used:
            raise HTTPException(403, "Запросите новую ссылку в Telegram")
        conn.execute("""INSERT INTO wealth_sessions(digest,purpose,expires_at)
                        VALUES (%s,'browser', 'infinity'::timestamptz)""", (digest(browser),))
    return cookie(JSONResponse({"ok": True}), browser, REMEMBER_MINUTES)


@router.post("/refresh")
def refresh_browser(request: Request):
    token = request.cookies.get(COOKIE, "")
    if not re.fullmatch(r"[a-zA-Z0-9_-]{40,100}", token):
        return {"remembered": False}
    with db_connection() as conn:
        row = conn.execute("""SELECT 1 FROM wealth_sessions WHERE digest=%s
                              AND purpose='browser' AND expires_at='infinity'""",
                           (digest(token),)).fetchone()
    if row:
        return cookie(JSONResponse({"remembered": True}), token, REMEMBER_MINUTES)
    return {"remembered": False}


@router.post("/lock")
def lock_browser(request: Request):
    require_owner_bot(request)
    with db_connection() as conn:
        conn.execute("DELETE FROM wealth_sessions WHERE purpose IN ('browser','ticket','setup')")
    return {"reply": "Доступ сохранённых браузеров отозван. Для установки пароля отправьте /password."}


if __name__=="__main__":
    authorize(sys.argv[1],"director",15)
