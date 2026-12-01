"""Exercise a complete document reload and conditional account reads on synthetic data."""
import asyncio
import mimetypes
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

from playwright.async_api import async_playwright, expect


def verify_live_opening(context, site, width):
    """Read-only, authenticated production check; report only timings and properties."""
    tab = context.new_page()
    tab.route("**/*", lambda route: route.continue_() if route.request.method in {"GET","HEAD","OPTIONS"}
              or route.request.url.endswith("/session/refresh") else route.abort())
    try:
        tab.goto(site + "/", wait_until="domcontentloaded")
        # Leave owner values inside the page. A full total must never be fabricated
        # while the authenticated snapshot is being read.
        tab.wait_for_function("""() => {
            const el = document.querySelector('[data-testid="portfolio-total"]');
            return el && /[0-9]/.test(el.textContent);
        }""", timeout=60000)
        elapsed = round(tab.evaluate("performance.now()"))
        timings = tab.evaluate("""async () => {
            const url = '/api/v1/director/tinvest/balances';
            const start = performance.now();
            const full = await fetch(url, {cache:'no-store'});
            if (!full.ok || full.headers.get('cache-control') !== 'no-store') throw Error('Unavailable private snapshot');
            const tag = full.headers.get('etag');
            if (!tag) throw Error('Missing snapshot version');
            await full.arrayBuffer();
            const mid = performance.now();
            const fast = await fetch(url,{cache:'no-store',headers:{'If-None-Match':tag}});
            // An import between the reads legitimately changes the response.
            const changed = fast.ok && fast.headers.get('etag') && fast.headers.get('etag') !== tag;
            if (fast.status !== 304 && !changed) throw Error('Conditional request failed');
            return [Math.round(mid-start), Math.round(performance.now()-mid), fast.status];
        }""")
        print("Live full document to confirmed assets / snapshot / conditional (ms) and status",
              width, [elapsed,*timings], flush=True)
    finally:
        tab.close()


async def check(browser, width, dist, baseline):
    context = await browser.new_context(viewport={"width":width, "height":844})
    page = await context.new_page()
    status, tag = 200, '"fixture-1"'
    last_start, reads = {}, []
    allow_backup = asyncio.Event()
    allow_backup.set()
    owner_sum = 43210

    async def dispatch(route):
        request = route.request
        path = urlsplit(request.url).path
        if path == "/":
            return await route.fulfill(path=str(dist / "index.html"),content_type="text/html")
        if path.startswith("/assets/"):
            asset = dist / "assets" / Path(path).name
            return await route.fulfill(path=str(asset),content_type=mimetypes.guess_type(asset.name)[0])
        if path in ("/api/v1/sync/state","/data-sync/state"):
            last_start["sync"] = asyncio.get_running_loop().time()
            await allow_backup.wait()
            await asyncio.sleep(.7)
            return await route.fulfill(json={"keys":{},"updated_at":None})
        if path.endswith("/tinvest/balances"):
            last_start["accounts"] = asyncio.get_running_loop().time()
            sent = request.headers.get("if-none-match")
            await asyncio.sleep(.7)
            reads.append(sent)
            if status == 401:
                return await route.fulfill(status=401,json={})
            if sent == tag:
                return await route.fulfill(status=304,headers={"ETag":tag})
            return await route.fulfill(headers={"ETag":tag},json={"items":[{
                "id":"vtb:8190","name":"Экран QA","origin":"vtb","amount":owner_sum,"asset_id":None,
                "observed_at":"2026-11-30T16:00:00Z","account_type":None}],"confirmed_categories":[]})
        if "/sms/budget-fact" in path:
            return await route.fulfill(json={"items":[], "months":{}})
        if path.endswith("/valuation"):
            return await route.fulfill(json={"rates":{"RUB":1},"currency":"RUB","date":"2026-11-30","stale":False})
        if path.endswith("/sms/categories"):
            return await route.fulfill(json={"categories":[],"deleted":{},"updated_ids":[]})
        if path.endswith("/period-values"):
            return await route.fulfill(json={"items":[]})
        return await route.fulfill(status=503,body="")

    await page.route("**/*", dispatch)
    asset = page.get_by_test_id("portfolio-total")
    times = []
    for i in range(3):
        if i:
            await page.reload(wait_until="domcontentloaded")
        else:
            await page.goto("http://wealth.test/",wait_until="domcontentloaded")
        await expect(asset).to_have_text(re.compile(r"43\s*210"))
        times.append(round(await page.evaluate("performance.now()")))
        if not baseline:
            assert abs(last_start["sync"] - last_start["accounts"]) < .5, "Account read waited for backup download"
    if not baseline:
        # Hold the complete backup until confirmed amounts appear; no raw-store writes
        # or editable controls may be mounted by a new browser before restoration.
        allow_backup.clear()
        await page.evaluate("localStorage.clear()")
        await page.reload(wait_until="domcontentloaded")
        await expect(page.get_by_test_id("opening-confirmed-total")).to_have_text(re.compile(r"43\s*210"))
        assert await page.evaluate("localStorage.getItem('finance-budget-store') === null")
        await expect(page.get_by_role("button")).to_have_count(0)
        allow_backup.set()
        await expect(asset).to_have_text(re.compile(r"43\s*210"))
        async with page.expect_response(lambda r:r.url.endswith("/tinvest/balances") and r.status==304):
            await page.evaluate("window.dispatchEvent(new Event('wealth-synchronization'))")
        await expect(asset).to_have_text(re.compile(r"43\s*210"))
        owner_sum,tag = 87000,'"fixture-2"'
        await page.evaluate("window.dispatchEvent(new Event('wealth-synchronization'))")
        await expect(asset).to_have_text(re.compile(r"87\s*000"))
        status = 401
        await page.evaluate("window.dispatchEvent(new Event('wealth-synchronization'))")
        await expect(page.get_by_role("link",name="Войти в Wealth")).to_be_visible()
        await expect(asset).to_have_count(0)
        await page.reload(wait_until="networkidle")
        await expect(page.get_by_role("link",name="Войти в Wealth")).to_be_visible()
        await expect(asset).to_have_count(0)
        assert reads[-1] is None, "A new document reused a financial response validator from a different session"
    print(width, "cold/reopen ms with two independent 700ms reads:", times, flush=True)
    await context.close()


async def main():
    dist = Path(sys.argv[1]) if len(sys.argv)>1 else Path("web/dist")
    baseline = "--baseline" in sys.argv
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path=os.environ.get("WEALTH_QA_CHROMIUM"))
        for width in (390,1440):
            await check(browser,width,dist,baseline)
        await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
