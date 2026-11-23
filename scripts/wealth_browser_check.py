"""Browser release check. Only synthetic preview data may appear in screenshots."""
import hashlib
import os
from pathlib import Path
import secrets
import subprocess
import sys

import httpx
from playwright.sync_api import sync_playwright, expect

SITE = "https://wealth.nighttech.ru"
LIVE = sys.argv[1] == "live"


def verify(context, width):
    page = context.new_page()
    page.set_default_timeout(25000)
    page.goto(SITE, wait_until="domcontentloaded")
    assert page.get_by_role("link", name="Войти через Telegram").is_visible()
    if LIVE:
        token = secrets.token_urlsafe(32)
        proof = hashlib.sha256(token.encode()).hexdigest()
        # The browser credential stays in process memory. Only its digest reaches the VPS.
        cmd = """sudo -n docker exec -i "$(sudo -n docker ps -q --filter label=com.docker.compose.project=wealth --filter label=com.docker.compose.service=api)" python -c 'from app.director.sessions import authorize; import sys; authorize(sys.stdin.readline().strip(),"browser",3)'"""
        subprocess.run(["ssh","wealth-target",cmd], input=proof+"\n", text=True, check=True)
        context.add_cookies([{"name":"__Host-wealth-session","value":token,"url":SITE,
                              "secure":True,"httpOnly":True,"sameSite":"Strict"}])
        # The live browser only reads owner data. No real data enters artifacts.
        page.route("**/*", lambda route: route.continue_() if route.request.method in {"GET","HEAD","OPTIONS"}
                   or route.request.url.endswith("/session/refresh") else route.abort())
        page.goto(SITE, wait_until="domcontentloaded")
    else:
        with httpx.Client(base_url="http://127.0.0.1:8081") as api:
            reply = api.post("/api/v1/session/ticket",headers={"Authorization":"Bearer "+os.environ["WEALTH_BOT_KEY"]})
            reply.raise_for_status()
            link = reply.json()["reply"].split("https://",1)[1]
        page.goto("https://"+link, wait_until="domcontentloaded")

    download = page.get_by_role("link", name="Скачать Wealth SMS для Android")
    expect(download).to_be_visible()
    assert download.get_attribute("href") == "/downloads/wealth-sms.apk"
    nav = page.get_by_role("navigation", name="Мобильная навигация" if width < 768 else "Основные разделы", exact=True)
    nav.get_by_role("link",name="Операции").click()
    expect(page.get_by_role("heading",name="История операций")).to_be_visible()
    with page.expect_response(lambda r: r.request.method == "GET" and r.url == SITE + "/api/v1/director/sms/recent") as refreshed:
        page.get_by_role("button",name="Обновить").click()
    assert refreshed.value.ok, f"SMS history returned HTTP {refreshed.value.status}"
    expect(page.get_by_role("button",name="Обновить")).to_be_enabled()
    assert not page.get_by_role("alert").count()
    if LIVE:
        history = page.get_by_role("list", name="Операции по SMS")
        empty = page.get_by_text("Операций пока нет.", exact=False)
        expect(history.or_(empty)).to_be_visible(timeout=25000)
    else:
        expect(page.get_by_role("list",name="Операции по SMS").get_by_role("listitem")).to_have_count(2)
        expect(page.get_by_text("ВТБ",exact=True)).to_be_visible()
        expect(page.get_by_text("Т-Банк",exact=True)).to_be_visible()
        Path("ui-evidence").mkdir(exist_ok=True)
        page.screenshot(path=f"ui-evidence/operations-{width}.png")
    page.get_by_role("link",name="Подключение телефона и загрузка Wealth SMS").click()
    expect(page.get_by_role("button",name="Предварительные операции")).to_be_visible()
    page.get_by_role("button",name="Предварительные операции").click()
    expect(page.get_by_role("status")).not_to_be_empty()
    if not LIVE:
        session = context.storage_state()
        with context.browser.new_context(storage_state=session,ignore_https_errors=True) as reopened:
            tab = reopened.new_page()
            tab.goto(SITE+"/transactions",wait_until="domcontentloaded")
            expect(tab.get_by_role("heading",name="История операций")).to_be_visible()
    print(("Live" if LIVE else "Preview"),width,"dashboard, SMS history and pairing controls passed")


with sync_playwright() as playwright:
    args = [] if LIVE else ["--host-resolver-rules=MAP wealth.nighttech.ru 127.0.0.1:9443","--no-proxy-server"]
    browser = playwright.chromium.launch(args=args)
    for width,height in ((390,844),(1440,900)):
        with browser.new_context(viewport={"width":width,"height":height},is_mobile=width<768,
                                 has_touch=width<768, ignore_https_errors=not LIVE) as ctx:
            verify(ctx,width)
    browser.close()
