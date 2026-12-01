import base64
import hashlib
import hmac
import time
import os
import secrets

from app.director.sessions import COOKIE, valid
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool


def session_signature(password, expiry):
    return hmac.new(password.encode(), f"wealth-session:{expiry}".encode(), hashlib.sha256).hexdigest()


async def owner_access(request, call_next):
    path = request.url.path
    protected = os.getenv("WEALTH_PRIVATE_API") == "1" or path.startswith("/api/v1/director")
    # These two machine endpoints independently check the ingest credential.
    if not protected or path in {"/health", "/api/v1/ingest/vtb", "/api/v1/ingest/parser-status"}:
        return await call_next(request)
    if path == "/api/v1/director/message" and request.method == "POST":
        key = os.getenv("WEALTH_BOT_KEY", "")
        if len(key) >= 32 and secrets.compare_digest(request.headers.get("authorization", "").encode(),
                                                     ("Bearer " + key).encode()):
            return await call_next(request)
    if path in {"/api/v1/director/sms/pair", "/api/v1/director/sms/events"} and request.method == "POST":
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response
    if path in {"/api/v1/session/login","/api/v1/session/work","/api/v1/session/setup",
                "/api/v1/session/lock", "/api/v1/session/ticket", "/api/v1/session/redeem"}:
        return await call_next(request)
    password = os.getenv("WEALTH_OWNER_PASSWORD", "")
    if len(password) < 20:
        return JSONResponse({"detail": "Owner access is not configured"}, status_code=503)
    expected = "Basic " + base64.b64encode(("owner:" + password).encode()).decode()
    supplied = request.headers.get("authorization", "")
    basic = secrets.compare_digest(expected.encode(), supplied.encode())
    expiry, _, signature = request.cookies.get("__Host-wealth", "").partition(".")
    valid_cookie = (expiry.isascii() and expiry.isdigit() and len(expiry) <= 11
                    and int(time.time()) < int(expiry)
                    and secrets.compare_digest(signature.encode(), session_signature(password, expiry).encode()))
    scoped = request.cookies.get(COOKIE, "")
    director_path = (path == "/api/v1/director" and request.method == "GET") or (path == "/api/v1/director/message" and request.method == "POST")
    bearer = supplied.removeprefix("Bearer ") if supplied.startswith("Bearer ") else ""
    def database_session_allowed():
        return valid(scoped, "browser") or (director_path and (valid(scoped, "director") or valid(bearer, "director")))
    allowed = basic or valid_cookie or await run_in_threadpool(database_session_allowed)
    if not allowed:
        return JSONResponse({"detail": "Требуется вход владельца"}, status_code=401,
                            headers={"WWW-Authenticate": 'Basic realm="Wealth", charset="UTF-8"'})
    if request.method not in {"HEAD", "GET", "OPTIONS"}:
        origin = request.headers.get("origin")
        if (origin and origin != "https://wealth.nighttech.ru") or request.headers.get("sec-fetch-site") == "cross-site":
            return JSONResponse({"detail": "Недопустимый источник запроса"}, status_code=403)
    response = await call_next(request)
    if basic and request.method == "GET" and path == "/api/v1/director":
        expiry = str(int(time.time()) + 43200)
        response.set_cookie("__Host-wealth", expiry + "." + session_signature(password, expiry),
                            max_age=43200, secure=True, httponly=True, samesite="strict", path="/")
    response.headers["Cache-Control"] = "no-store"
    return response
