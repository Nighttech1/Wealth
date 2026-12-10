"""Browser release check. Only synthetic preview data may appear in screenshots."""
import hashlib
from collections import Counter
import os
import re
import zipfile
from uuid import uuid4
from pathlib import Path
import secrets
import subprocess
import sys
import time

import httpx
from playwright.sync_api import sync_playwright, expect

SITE = "https://wealth.nighttech.ru"
LIVE = sys.argv[1] == "live"


def check_compact_overview(page):
    header = page.locator("header").filter(has=page.get_by_test_id("portfolio-total"))
    metrics = header.locator(".wealth-performance")
    plan = header.get_by_role("button", name=re.compile("Финансовый план"))
    expect(metrics).to_be_visible()
    expect(plan).to_be_visible()
    expect(header.locator("[data-reconciliation]")).to_have_count(0)
    expect(header.locator("summary").filter(has_text=re.compile("Состав и даты|Как считается доходность"))).to_have_count(0)
    grid, button = metrics.bounding_box(), plan.bounding_box()
    assert 0 <= button["y"] - (grid["y"] + grid["height"]) <= 32
    coverage = metrics.get_by_role("button", name=re.compile("медиана открытых позиций"))
    total = metrics.locator('[data-metric="total"]')
    total.hover()
    expect(total.get_by_role("tooltip")).to_be_visible()
    expect(total.get_by_role("tooltip")).to_contain_text("внешних пополнений")
    if LIVE:
        # Print counts and reason text only, never position names or balances.
        print("Result gaps:", total.get_by_role("tooltip").locator("section strong").all_text_contents(), flush=True)
    coverage.focus()
    coverage.press("Enter")
    dialog = page.get_by_role("dialog", name="Охват доходности")
    expect(dialog).to_be_visible()
    expect(dialog.get_by_text("Медиана использует фактический XIRR", exact=False)).to_be_visible()
    median = metrics.get_by_test_id("annual-median")
    eligible = int(median.get_attribute("data-eligible"))
    covered = int(median.get_attribute("data-covered"))
    expect(dialog.locator("[data-coverage-row]")).to_have_count(eligible)
    expect(dialog.locator('[data-included="true"]')).to_have_count(covered)
    if LIVE:
        print("Portfolio coverage · covered / eligible / priced / % of known value / monthly broker accounts",
              covered, eligible, median.get_attribute("data-priced"), median.get_attribute("data-priced-share"),
              median.get_attribute("data-month-accounts"), "lifetime", dialog.locator("[data-whole-lifetime]").count(), flush=True)
    dialog.get_by_role("button", name="Закрыть охват доходности").click()
    expect(dialog).to_have_count(0)
    metrics.get_by_test_id("annual-weighted").get_by_role("button").click()
    xirr = page.get_by_role("dialog", name="Расчёт XIRR")
    expect(xirr.get_by_label("Формула XIRR")).to_be_visible()
    expect(xirr.get_by_text("XIRR показывает", exact=False)).to_be_visible()
    xirr.get_by_role("button",name="Закрыть расчёт XIRR").press("Escape")
    expect(xirr).to_have_count(0)


def verify_sticky_ledger(page, scroller, toolbar):
    # A short dataset still needs to exercise vertical as well as horizontal scroll.
    original_height = scroller.evaluate("el => el.style.maxHeight")
    scroller.evaluate("""el => {
        el.style.maxHeight = Math.min(175, el.querySelector('table').offsetHeight - 20) + 'px';
        el.scrollTo(0, 0);
    }""")
    toolbar.evaluate("""el => {
        window.scrollTo({top:0,behavior:'instant'});
        const header = document.querySelector('header');
        window.scrollBy(0, el.getBoundingClientRect().top - header.offsetHeight + 8);
    }""")
    scroller.evaluate("el => el.scrollTo(80, 40)")
    assert scroller.evaluate("""el => {
        const head = el.querySelector('thead'), rect = el.getBoundingClientRect();
        return el.scrollTop > 0 && el.scrollLeft > 0 &&
            Math.abs(head.getBoundingClientRect().top - rect.top) < 3 &&
            Math.abs(head.querySelector('th').getBoundingClientRect().left - rect.left) < 3;
    }"""), "Column and row headings must stay visible after scrolling on a phone"
    assert toolbar.evaluate("""el => {
        const rect = el.getBoundingClientRect(), header = document.querySelector('header');
        const control = el.querySelector('summary,button'), box = control.getBoundingClientRect();
        return Math.abs(rect.top-header.getBoundingClientRect().bottom)<2 &&
            control.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
    }"""), "Table controls must be pinned beneath the navigation and receive taps"
    scroller.evaluate("(el,height) => {el.style.maxHeight=height;el.scrollTo(0,0)}", original_height)


def set_column_mode(table, key, mode):
    header = table.locator(f'thead th[data-column="{key}"]')
    if header.get_attribute("data-mode") != mode:
        header.get_by_role("button").click()
    expect(header).to_have_attribute("data-mode", mode)
    expect(header.get_by_role("button")).to_have_attribute("aria-pressed", str(mode == "percent").lower())


def verify_asset_tables(page, width):
    context = page.context
    # Synthetic holdings and a simulated broker refresh, isolated from the main preview fixture.
    with context.browser.new_context(storage_state={"cookies": context.cookies(), "origins": []},
                                     viewport={"width": width, "height": 844 if width < 768 else 900},
                                     ignore_https_errors=True, has_touch=width<768) as isolated:
        tab = isolated.new_page()
        tab.route("**/api/v1/sync/state", lambda route: route.fulfill(json={"keys": {}, "updated_at": None})
                  if route.request.method == "GET" else route.abort())
        tab.goto(SITE, wait_until="domcontentloaded")
        expect(tab.get_by_role("region", name="Портфели", exact=True)).to_be_visible()
        # Seed after the normal first-open migration has initialized this browser.
        tab.evaluate("""() => localStorage.setItem("finance-visible-categories", JSON.stringify(["qa-table"]))""")
        tab.evaluate("""() => localStorage.setItem("finance-portfolio", JSON.stringify({
          netWorthRub: 900, changePercent: 0, currency: "RUB", categories: [{ id: "qa-table", title: "Тестовый портфель",
            color: "#22d3ee", totalRub: 900, items: [
              { id: "qa-first", name: "Первый актив", enteredByOwner: true, valueRub: 300, metric: "" },
              { id: "qa-second", name: "Второй актив", enteredByOwner: true, valueRub: 600, metric: "" }
            ] }]
        }))""")

        data = page.evaluate("""async () => {
          const r = await fetch('/api/v1/director/tinvest/balances', {cache:'no-store'});
          if (!r.ok) throw Error('Cannot read preview balances');
          return r.json();
        }""")
        account = next(i for i in data["items"] if i["id"] == "broker:qa-car")
        data["items"] = [account]
        account["positions"] = [
            {"instrument": "QA-B", "name":"Тестовая облигация", "gainPercent":"-5", "priceGain":"-1500", "ticker":"BOND-QA-B", "kind": "bond", "quantity": "3", "price": "10000", "currency": "rub"},
            {"instrument": "QA-A", "name":"Тестовая акция", "gainPercent":"25", "priceGain":"1250", "ticker":"SHARE-QA-A", "kind": "share", "quantity": "5", "price": "1250", "averagePrice": "1000", "currency": "rub",
             "annualPayouts": {"asOf": "2026-11-27", "amounts": {"rub": "100"}}},
        ]
        account["positions"][0].update(accrued="0", bondProjection={"asOf":"2026-11-27", "terms":{
            "currency":"rub", "maturity":"2027-11-27", "payments":[
                {"day":"2027-11-27","amount":"250"}, {"day":"2027-11-27","amount":"9500"}]}})
        account["positions"].extend({"instrument": f"QA-{n:02}", "kind": "share", "quantity": "1",
                                     "price": "100", "averagePrice": "100", "priceGain": "0", "currency": "rub",
                                     "annualPayouts":{"asOf":"2026-11-27","amounts":{}}} for n in range(12))
        account["payouts"] = [{"month":"2026-01","instrument_key":None,"ticker":"SHARE-QA-A","currency":"rub","amount":75},
                              {"month":"2026-06","instrument_key":None,"ticker":"SHARE-QA-A","currency":"rub","amount":25}]
        account["positions"][2].update(name="Длинная выплата", ticker="FIXTURE-LONG")
        account["payouts"].append({"day":"2026-10-15","month":"2026-10","kind":"OPERATION_TYPE_DIVIDEND",
                                  "instrument_key":None,"ticker":"FIXTURE-LONG","currency":"rub","amount":"12345678.91"})
        account["income_since"]="2020-01-01"
        account["observed_at"]="2026-11-27T12:00:00+03:00"
        account["month_ends"] = {"2026-07": {"amount": 0, "positions": []},
                                "2026-09": {"amount": 15000, "positions": []},
                                "2026-11": {"amount": 36000, "positions": []}}
        account["payouts"].extend([
            {"month":"2024-02","day":"2024-02-19","kind":"OPERATION_TYPE_DIVIDEND","instrument_key":None,"ticker":"SHARE-QA-A","currency":"rub","amount":20},
            {"month":"2026-06","day":"2026-06-17","kind":"OPERATION_TYPE_DIVIDEND_TAX","instrument_key":None,"ticker":"SHARE-QA-A","currency":"rub","amount":-13},
            {"month":"2099-01","instrument_key":None,"ticker":"SHARE-QA-A","currency":"rub","amount":9999}])
        opening = [dict(position) for position in account["positions"]]
        opening[0]["price"] = "10500"
        opening[1]["price"] = "1000"
        for key, amount, stamp in [("2025-12",35000,"2025-12-31"), ("2026-10",35500,"2026-10-31")]:
            account["month_ends"][key] = {"amount":amount, "positions":opening,"observed_at":stamp+"T18:00:00Z"}
        account["roi_complete"] = True
        account["roi_since"] = "2025-01-01T00:00:00Z"
        account["roi_flows"] = [{"at":"2026-11-09T10:00:00Z","kind":"deposit","amount":200,"currency":"rub","instrument_key":None,"ticker":""}]
        account["fx_by_day"]={d:{"RUB":1,"USD":100,"EUR":110} for d in [
            "2025-12-31","2026-01-15","2026-06-15","2026-06-17","2026-10-15","2026-10-31","2026-11-09","2026-11-27"]}
        for receipt in account["payouts"]:
            day = receipt.get("day") or receipt["month"]+"-15"
            receipt["day"] = day
            receipt.setdefault("kind","OPERATION_TYPE_DIVIDEND")
            if day.startswith("2026-"):
                position = next(p for p in account["positions"] if p.get("ticker")==receipt["ticker"])
                account["roi_flows"].append({"at":day+"T12:00:00Z","kind":"payout",
                    "operation_type":receipt["kind"],"currency":"rub","amount":receipt["amount"],
                    "instrument_key":position["instrument"],"ticker":receipt["ticker"]})
        account["value_history"] = {"2026-11-25": 36000, "2026-11-26": 36900, "2026-11-27": 37450}
        account["amount"] = 37450
        account["asset_classes"]["shares"] = "7450"
        if width == 1440:
            tab.evaluate("""() => localStorage.setItem('wealth-column-order:broker:qa-car', JSON.stringify(
                ['name','quantity','averagePrice','price','valueRub','gainPercent','forecastYield','forecast','priceGain','income']))""")
        tab.clock.install(time="2026-11-27T12:00:00+03:00")
        tab.route("**/api/v1/director/tinvest/balances", lambda route: route.fulfill(json=data))
        tab.reload(wait_until="domcontentloaded")
        verify_linked_goal(tab, require_car=True)
        category = tab.get_by_role("table", name="Позиции портфеля Тестовый портфель")
        category.get_by_role("button",name=re.compile("Вид не определён")).click()
        expect(category.get_by_role("rowheader", name=re.compile("Первый актив"))).to_be_visible()
        expect(category.get_by_role("textbox")).to_have_count(0)
        card = tab.get_by_role("article").filter(has=category)
        card.get_by_text("Поиск и фильтры", exact=True).click()
        card.get_by_role("searchbox").fill("Второй")
        expect(category.locator("tr[data-position]")).to_have_count(1)
        holdings = tab.get_by_role("table", name="Позиции портфеля На машину", exact=True)
        holdings.get_by_role("button", name=re.compile("Акции")).click()
        holdings.get_by_role("button", name=re.compile("Облигации")).click()
        overview_header = tab.locator("header").filter(has=tab.get_by_test_id("portfolio-total"))
        account_header = tab.get_by_role("article").filter(has=holdings).locator("header")
        check_compact_overview(tab)
        history = tab.get_by_role("region", name="Динамика стоимости портфеля")
        expect(history).to_be_visible()
        selector = history.get_by_role("combobox", name="Портфель")
        if selector.count():
            selector.select_option("broker:qa-car")
        history.get_by_role("button", name="90 дней").click()
        history.get_by_role("button", name="Выплаты", exact=True).click()
        expect(history.get_by_role("button", name="Выплаты", exact=True)).to_have_attribute("aria-pressed","true")
        history.get_by_role("button", name="Цена активов").click()
        dot = history.locator(".recharts-line-dot").last
        dot.scroll_into_view_if_needed()
        if width < 768:
            dot.tap()
        else:
            dot.hover()
        expect(history.get_by_role("status")).to_contain_text("27.11.2026")
        expect(history.get_by_role("status")).to_contain_text(re.compile(r"37\s*450"))
        donut = account_header.get_by_role("img", name="Распределение портфеля На машину").bounding_box()
        chart = account_header.locator(".wealth-portfolio-donut")
        chart.scroll_into_view_if_needed()
        point = chart.evaluate("""chart => {
            const r = chart.getBoundingClientRect();
            for (let y = Math.ceil(r.top); y < r.bottom; y += 2)
              for (let x = Math.ceil(r.left); x < r.right; x += 2)
                if (document.elementFromPoint(x,y)?.closest('.recharts-pie-sector')) return {x,y};
        }""")
        assert point, "A visible donut segment must receive pointer events"
        tab.mouse.move(point["x"],point["y"])
        expect(chart.locator(".recharts-tooltip-wrapper")).to_contain_text(re.compile(r"(Облигации|Акции).*₽.*%",re.S))
        tab.mouse.move(0,0)
        metric_box = account_header.locator(".wealth-performance").bounding_box()
        assert donut["width"] >= (80 if width == 390 else 125)
        assert donut["x"] + donut["width"] <= metric_box["x"]
        expect(overview_header.get_by_test_id("annual-median")).to_be_visible()
        expect(overview_header.get_by_test_id("annual-weighted")).to_be_visible()
        for section in (overview_header, account_header):
            metrics = section.locator(".wealth-performance > [data-metric]")
            expect(metrics).to_have_count(6 if section == overview_header else 4)
            for metric in metrics.all():
                label = metric.locator("dt button")
                expect(label).to_be_visible()
                assert label.inner_text().strip(), "Financial labels must be readable without hover"
            total = section.locator('[data-metric="total"]')
            toggle = total.locator("button")
            expect(toggle).to_have_text("Результат")
            expect(total.locator(".wealth-coverage")).to_have_count(1)
            payouts = section.locator('[data-metric="annual"]')
            amounts = payouts.locator("dd").first
            money_pair = amounts.inner_text()
            assert " / " in money_pair and "₽" in money_pair
            payouts.get_by_role("button").click()
            expect(amounts).to_contain_text("%")
            payouts.get_by_role("button").press("Enter")
            expect(amounts).to_have_text(money_pair)
            toggle.focus()
            toggle.press("Enter")
            expect(toggle).to_have_attribute("aria-expanded","true")
            toggle.press("Escape")
            expect(toggle).to_have_attribute("aria-expanded","false")
        expect(account_header.get_by_role("region", name="Сверка стоимости")).to_have_count(0)
        expect(account_header.get_by_text("Состав и даты", exact=False)).to_have_count(0)
        periods = tab.get_by_role("group", name="Период результата активов")
        expect(periods.get_by_role("button", name="Месяц")).to_have_attribute("aria-pressed", "true")
        expect(account_header.locator('[data-metric="total"] dd').first).to_have_text(re.compile(r"1\s*750"))
        periods.get_by_role("button", name="С 1 января").click()
        expect(account_header.locator('[data-metric="total"] dd').first).to_have_text(re.compile(r"2\s*250"))
        headers = holdings.locator('thead th[data-column]')
        keys = headers.evaluate_all("nodes=>nodes.map(th=>th.dataset.column)")
        assert keys[:2] == ["name","totalReturn"]
        assert len(keys) == len(set(keys)) and "gainPercent" not in keys and "forecastYield" not in keys
        if width == 1440:
            assert keys[-3:] == ["priceGain","forecast","income"], "Legacy layout should retain the user's column order"
        unknown = holdings.locator("tr[data-position]").filter(has_text="QA-B")
        expect(unknown.locator('[data-column="ytm"]')).to_contain_text(re.compile(r"[-−]2,5\s*%"))
        expect(unknown).to_have_attribute("data-status","negative")
        expect(tab.get_by_role("img", name="Распределение портфеля На машину",exact=True)).to_be_visible()
        expect(holdings).to_contain_text("QA-A")
        expect(holdings).to_contain_text("QA-B")
        assert holdings.evaluate("t=>{const scroller=t.parentElement; scroller.scrollLeft=120; return scroller.scrollLeft>0}")

        stock = holdings.locator("tr[data-position]").filter(has_text="QA-A")
        expect(stock.locator('[data-column="cashYield"]')).to_have_text(re.compile(r"8\s*%"))
        expect(stock.locator('[data-column="quantity"]')).to_have_text("5")
        expect(stock.locator('[data-column="forecast"]')).to_have_text("500")
        subtotal = holdings.locator("tr.wealth-subtotal").filter(has_text="Акции")
        expect(stock.locator('[data-column="totalReturn"] strong')).to_have_text(re.compile(r"\+1\s*337\s*₽"))
        for key, expected in [("forecast", "10"), ("priceGain","25"),
                              ("averagePrice","100"), ("price","125"), ("valueRub","16,69")]:
            set_column_mode(holdings, key, "percent")
            field = stock.locator(f'[data-column="{key}"]')
            expect(field.locator("summary") if field.locator("summary").count() else field).to_have_text(expected)
            if key != "forecast":  # Persist one percentage selection across navigation and currency changes.
                set_column_mode(holdings, key, "amount")
        expect(stock.locator('[data-column="income"] summary')).to_have_text("100")
        wide_value = holdings.locator('tr[data-position] [data-column="income"] summary').filter(has_text=re.compile(r"^12\s345\s678,91$"))
        expect(wide_value).to_have_text(re.compile(r"^12\s345\s678,91$"))
        assert wide_value.evaluate("""cell => {
            const text = document.createRange();
            text.selectNodeContents(cell);
            const bounds = text.getBoundingClientRect(), box = cell.closest("td").getBoundingClientRect();
            return text.getClientRects().length === 1 && bounds.left >= box.left - 1 && bounds.right <= box.right + 1;
        }"""), "Full eight-digit amount must fit on one line, including its fractional part"
        expect(subtotal.locator('[data-column="valueRub"]')).to_have_text(re.compile(r"^7\s*450$"))
        expect(subtotal.locator('[data-column="income"] summary')).to_have_text(re.compile(r"^12\s345\s778,91$"))
        scroller=holdings.locator("..")
        scroller.evaluate("el=>{el.scrollIntoView({block:'center'});el.scrollLeft=0;el.scrollTop=0}")
        # Result cells now open the attribution dialog. Start dragging on a
        # plain data cell so the same gesture cannot be interpreted as a tap.
        point = scroller.evaluate("""el => {
            const box=el.getBoundingClientRect();
            for(let y=Math.min(innerHeight-80,box.bottom-8);y>box.top+80;y-=9)
              for(let x=box.right-8;x>box.left+78;x-=9){
                const node=document.elementFromPoint(x,y);
                if(el.contains(node) && node.closest('tbody td,tbody th') &&
                   !node.closest('button,input,select,summary,a,[data-no-drag-scroll]')) return [x,y];
              }
        }""")
        assert point, "A holdings table must offer a grabbable data surface"
        x,y=point
        tab.mouse.move(x,y)
        tab.mouse.down()
        tab.mouse.move(x-70,y-65,steps=8)
        tab.mouse.up()
        assert scroller.evaluate("el=>el.scrollLeft>0 && el.scrollTop>0")
        if width<768:
            scroller.evaluate("el=>{el.scrollLeft=0;el.scrollTop=0}")
            session=isolated.new_cdp_session(tab)
            for action,dx,dy in [("touchStart",0,0),("touchMove",20,15),("touchMove",75,54),("touchEnd",0,0)]:
                session.send("Input.dispatchTouchEvent",{"type":action,"touchPoints":
                    [] if action=="touchEnd" else [{"x":x-dx,"y":y-dy}]})
            tab.wait_for_function("el=>el.scrollLeft>0 || el.scrollTop>0",arg=scroller.element_handle())
        header = holdings.get_by_role("button", name="Цена сейчас", exact=True)
        # Bring two adjacent headings inside the scroller, then drag the first.
        header.evaluate("""el=>{
            el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
            const scroller=el.closest('[role=region]');
            scroller.scrollLeft+=el.getBoundingClientRect().left-scroller.getBoundingClientRect().left-8;
        }""")
        destination = holdings.locator("thead th").nth(keys.index("price")+1).get_by_role("button")
        price_index = keys.index("price")
        header.hover()
        tab.mouse.down()
        try:
            destination.hover()
        finally:
            tab.mouse.up()
        expect(holdings.locator("thead th").nth(price_index+1)).to_have_attribute("data-column","price")
        header.press("Alt+ArrowLeft")
        header.focus()
        header.press("Alt+ArrowLeft")
        assert holdings.locator("thead th").nth(price_index-1).get_attribute("data-column") == "price"
        persisted_order = headers.evaluate_all("nodes=>nodes.map(th=>th.dataset.column)")
        assert persisted_order != keys
        expect(stock.locator('[data-column="price"]')).to_have_css("text-align","center")
        if width == 1440:
            resize = holdings.get_by_role("separator",name="Ширина столбца «Цена сейчас»")
            # Column reordering animates the headers. Advance the fixture clock before grabbing the new edge.
            tab.clock.run_for(500)
            resize.evaluate("el=>el.scrollIntoView({inline:'center',block:'center',behavior:'instant'})")
            resize.hover()
            rect = resize.bounding_box()
            initial = int(resize.get_attribute("aria-valuenow"))
            x, y = rect["x"] + rect["width"]/2, rect["y"] + rect["height"]/2
            assert resize.evaluate("el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}")
            tab.mouse.move(x,y)
            tab.mouse.down()
            tab.mouse.move(x+28,y,steps=5)
            tab.mouse.up()
            expect(resize).to_have_attribute("aria-valuenow",str(initial+28))
            assert tab.evaluate("JSON.parse(localStorage.getItem('wealth-holding-widths:broker:qa-car')).price") == initial+28
        expect(holdings.locator('thead th[data-column="price"]')).to_have_attribute("data-mode","amount")
        expect(holdings.locator("tr[data-position]")).to_have_count(14)
        assert holdings.evaluate("t=>t.parentElement.scrollHeight > t.parentElement.clientHeight && t.parentElement.clientHeight <= t.querySelector('tr[data-position]').offsetHeight * 10 + 2")
        account["positions"][1].update(price="1100", priceGain="500", gainPercent="10")
        account["asset_classes"]["shares"] = "6700"
        account["amount"] = 36700
        with tab.expect_response(lambda r:r.url.endswith("/tinvest/balances")):
            tab.clock.fast_forward(61000)
        expect(holdings.get_by_role("row").filter(has_text="QA-A")).to_contain_text(re.compile(r"1\s*100"))
        dynamics = tab.get_by_role("table",name="Динамика по периодам")
        assert dynamics.locator('tr[data-kind="total"]').evaluate("""row=>{
            const scroller=row.closest('.drag-scroll-area'), left=scroller.scrollLeft;
            scroller.scrollLeft=left>20?0:80;
            const opaque=node=>getComputedStyle(node).backgroundColor.startsWith('rgb(');
            const result=opaque(row) && opaque(row.cells[0]);
            scroller.scrollLeft=left;
            return result;
        }"""), "Total row and pinned label must remain opaque when scrolled"
        account = dynamics.get_by_role("row").filter(has_text="На машину")
        account.get_by_role("button").click()
        def roi(selector, period, expected, *, annual=False):
            attribute = "data-year-roi" if annual else "data-period-roi"
            field = selector.locator(f'[{attribute}="{period}"]')
            expect(field).to_have_attribute("data-roi-value", re.compile(r"-?\d"))
            assert abs(float(field.get_attribute("data-roi-value")) - expected) < 0.001
        roi(account, "2026-11", 100*(36700-35500-200)/(35500+200))
        roi(account, "2026", 100*(36700-35000-200)/(35000+200), annual=True)
        group = dynamics.get_by_role("row").filter(has_text="Облигации")
        group.get_by_role("button").click()
        expect(dynamics.get_by_text("Тестовая облигация · QA-B",exact=True)).to_be_visible()
        bond = dynamics.locator('tr[data-dynamics-row="broker:qa-car/QA-B"]')
        roi(bond, "2026-11", 100*(10000-10500)/10500)
        roi(bond, "2026", 100*(10000-10500)/10500, annual=True)
        explanation = bond.locator('[data-year-roi="2026"] details')
        expect(explanation.locator("summary")).to_have_text(re.compile(r"[-−]4,76\s*%"))
        explanation.locator("summary").click()
        expect(explanation.locator("small")).to_contain_text(re.compile(r"31\s*500"))
        explanation.locator("summary").click()
        shares = dynamics.locator("tr").filter(has=tab.get_by_text("Акции",exact=True))
        shares.get_by_role("button").click()
        stock_roi = dynamics.locator('tr[data-dynamics-row="broker:qa-car/QA-A"]')
        roi(stock_roi, "2026-11", 10)
        assert dynamics.locator('tbody tr').evaluate_all(
            "rows=>rows.every(row=>row.querySelector('[data-year-roi]'))")

        verify_november_roi(tab, dynamics)

        # These fixture costs are for the 120 USD remaining after a partial sale.
        broker = data["items"][0]
        broker["positions"].extend([
            {"kind":"available_cash","instrument":"USD","quantity":"120","currency":"rub","price":"100",
             "cashUnitCosts":{"RUB":str(10400/120), "EUR":str((8000/90+5000/100)/150)}},
            {"kind":"available_cash","instrument":"EUR","quantity":"2","currency":"rub","price":"110"},
        ])
        broker["amount"] += 12220

        # Exercise currency selection, persistence after navigation and conversion on both viewports.
        tab.goto(SITE+"/settings")
        guide = tab.get_by_role("link",name="Справочник",exact=True)
        contents = tab.get_by_role("navigation",name="Содержание настроек")
        expect(contents.get_by_role("link").last).to_have_text("Справочник")
        guide.click()
        glossary = tab.locator("#metric-guide")
        expect(glossary.get_by_role("heading",name="Справочник",exact=True)).to_be_in_viewport()
        for term in ["Результат", "Выплаты за год · факт / прогноз", "Свободная валюта", "ROI счёта за период"]:
            expect(glossary.get_by_text(term,exact=True)).to_be_attached()
        tab.goto(SITE+"/settings#valuation")
        with tab.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/valuation/USD")) as saved_fx:
            tab.get_by_label("Валюта портфеля").select_option("USD")
        assert saved_fx.value.ok
        tab.goto(SITE)
        # This USD fixture verifies January and June dividends across a full year.
        periods.get_by_role("button", name="С 1 января").click()
        holdings=tab.get_by_role("table",name="Позиции портфеля На машину",exact=True)
        holdings.get_by_role("button",name=re.compile("Акции")).click()
        holdings.get_by_role("button",name=re.compile("^Деньги")).click()
        usd = holdings.locator('tr[data-position="broker:qa-car/USD"]')
        expect(usd.locator('[data-column="priceGain"]')).to_have_text("0")
        expect(usd.locator('[data-column="valueRub"]')).to_have_text("120")
        stock=holdings.locator("tr[data-position]").filter(has_text="QA-A")
        expect(stock.locator('[data-column="income"] summary')).to_have_text("1")
        assert holdings.locator('thead th').evaluate_all("nodes=>nodes.map(th=>th.dataset.column)") == persisted_order
        expect(holdings.locator('th[data-column="forecast"]')).to_have_attribute("data-mode","percent")
        expect(stock.locator('[data-column="forecast"]')).to_have_text("10")
        set_column_mode(holdings,"forecast","amount")
        expect(stock.locator('[data-column="forecast"]')).to_have_text("5")
        expect(stock.locator('[data-column="totalReturn"] strong')).to_have_text(re.compile(r"\+5,87\s*\$"))
        stock.locator('[data-column="income"] summary').click()
        expect(stock.locator('[data-column="income"]')).to_contain_text("Дивиденды")
        expect(stock.locator(".wealth-receipts li").first).to_have_css("white-space","nowrap")
        expect(stock.locator('[data-column="price"]')).to_have_text("11")
        tab.goto(SITE+"/settings#valuation")
        expect(tab.get_by_label("Валюта портфеля")).to_have_value("USD")
        with tab.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/valuation/EUR")) as saved_eur:
            tab.get_by_label("Валюта портфеля").select_option("EUR")
        assert saved_eur.value.ok
        tab.goto(SITE)
        holdings.get_by_role("button",name=re.compile("^Деньги")).click()
        expect(usd.locator('[data-column="priceGain"]')).to_have_text("-2,02")
        tab.goto(SITE+"/settings#valuation")
        with tab.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/valuation/RUB")) as reset:
            tab.get_by_label("Валюта портфеля").select_option("RUB")
        assert reset.value.ok
        tab.goto(SITE)
        holdings.get_by_role("button",name=re.compile("^Деньги")).click()
        expect(usd.locator('[data-column="valueRub"]')).to_have_text(re.compile(r"^12\s000$"))
        expect(usd.locator('[data-column="priceGain"]')).to_have_text(re.compile(r"^1\s600$"))
        set_column_mode(holdings,"priceGain","percent")
        expect(usd.locator('[data-column="priceGain"]')).to_have_text("15,38")
        eur = holdings.locator('tr[data-position="broker:qa-car/EUR"]')
        expect(eur.locator('[data-column="valueRub"]')).to_have_text("220")
        expect(eur.locator('[data-column="priceGain"]')).to_have_text("—")

        # Only executed payouts and charges appear in the portfolio reference rows.
        broker.update(amount=67000, budget_cash={"2026-11":{"deposit":20000,"income":1105.31,"expense":99.87}}, roi_flows=[{
            "at":"2026-11-20T10:00:00Z","kind":"deposit","amount":20000,"currency":"rub","ticker":"","instrument_key":None}])
        broker["month_ends"]={"2026-10":{"amount":100000,"positions":[],"observed_at":"2026-10-31T20:00:00Z"}}
        broker["observed_at"]="2026-11-27T12:00:00+03:00"
        tab.get_by_role("button",name="Добавить портфель").click()
        dialog=tab.get_by_role("dialog")
        dialog.get_by_label("Название",exact=True).fill("Резерв QA")
        dialog.get_by_role("button",name="Создать").click()
        tab.get_by_role("link",name="Бюджет",exact=True).first.click()
        budget=tab.get_by_role("table",name="Бюджет по статьям")
        select_budget_month(tab,"Ноябрь")
        with tab.expect_response(lambda response: response.url.endswith("/tinvest/balances")) as updated:
            tab.evaluate('window.dispatchEvent(new Event("wealth-synchronization"))')
        assert updated.value.ok
        for side, amount in [("in",r"^1\s105,31$"), ("out",r"^99,87$")]:
            cells = budget.locator(f'tr[data-budget-row="portfolio:{side}:broker:qa-car"] td')
            expect(cells.nth(1)).to_have_text(re.compile(amount))
            expect(cells.nth(11)).to_have_text(re.compile(amount))
        for direction, fallback in [("in","inc-unmapped"),("out","exp-unmapped")]:
            lines=budget.locator(f'tr[data-budget-row^="portfolio:{direction}:"]')
            expect(lines.filter(has_text="Резерв QA")).to_have_count(1)
            expect(lines.filter(has_text="На машину")).to_have_count(1)
            expect(budget.locator(f'tr[data-budget-row^="portfolio:{direction}:"] + tr[data-budget-row="{fallback}"]')).to_have_count(1)


def verify_linked_goal(page, require_car=False):
    # Compare the displayed history to the same account used for the goal card.
    card = page.get_by_role("region", name="Финансовые цели").get_by_role("button").filter(
        has=page.locator("[data-goal-balance]")).filter(has_text=re.compile("машин|авто", re.I)).first
    if require_car:
        expect(card).to_be_visible()
    elif not card.count():
        has_source = page.evaluate("""async () => {
            const {items} = await (await fetch('/api/v1/director/tinvest/balances')).json();
            return items.some(i=>i.origin==='broker' && (i.purpose==='car' || !i.purpose && /на (машину|авто)/i.test(i.name)));
        }""")
        assert not has_source, "Found the car account but no linked goal card"
        print("Car goal verification: no matching broker account")
        return
    source_id = card.locator("[data-goal-balance]").get_attribute("data-goal-balance")
    source = page.evaluate("""async id => {
        const {items} = await (await fetch('/api/v1/director/tinvest/balances')).json();
        const fx = await (await fetch('/api/v1/director/valuation')).json();
        const account = items.find(i=>i.id===id);
        const month = new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',timeZone:'Europe/Moscow'}).format(new Date(account.observed_at));
        const balances = Object.fromEntries(Object.entries(account.month_ends ?? {}).filter(([key])=>key<month)
            .map(([key,snapshot])=>[key,Number(snapshot.amount)]));
        balances[month] = Number(account.amount);
        const expected = Object.fromEntries(Object.entries(balances).map(([key,n])=>[key,new Intl.NumberFormat('ru-RU',
            {maximumFractionDigits:2}).format(n/fx.rates[fx.currency])]));
        return {expected, month, latest:Number(account.amount)};
    }""", source_id)
    card.click()
    dialog = page.get_by_role("dialog")
    history = dialog.get_by_role("table", name="История брокерского счёта")
    expect(history).to_be_visible()
    chart = dialog.locator("[data-last-observed-period]")
    expect(chart).to_have_attribute("data-last-observed-period", source["month"])
    assert float(chart.get_attribute("data-last-observed-amount")) == source["latest"]
    correct = history.evaluate("""(table,expected)=>{
        const rows = Array.from(table.querySelectorAll('tbody tr[data-period]'));
        const seen = new Set(rows.map(row=>row.dataset.period));
        return Object.keys(expected).every(period=>seen.has(period)) &&
            rows.every(row=>row.lastElementChild.textContent===(expected[row.dataset.period]??'—'));
    }""", source["expected"])
    assert correct, "Goal history must contain exactly the reported balances; unknown facts stay blank"
    dialog.get_by_role("button",name="Закрыть",exact=True).click()
    print("Car goal chart and table match observed account balances")


def verify_live_calendar(page):
    # Migration 026 schedules an asynchronous import. Allow a five-minute broker retry.
    read_calendar = """async () => {
        const response = await fetch('/api/v1/director/tinvest/balances', {cache:'no-store'});
        if (!response.ok) throw Error('Could not read valuation sources');
        const {items} = await response.json();
        const counts = {share:0,bond:0}, eligible = [];
        for (const account of items.filter(a=>a.origin==='broker' && a.asset_id!=='@skip')) {
            for (const p of account.positions??[]) {
                if (!Object.hasOwn(counts,p.kind) || !(Number(p.quantity)>0) || !(p.uid || p.figi)) continue;
                eligible.push({account,p});
                if (p.annualPayouts) counts[p.kind]++;
            }
        }
        if (!eligible.length) return {counts};
        const loaded = eligible.filter(({p})=>p.annualPayouts);
        if (!loaded.length) return false;
        const fx = await (await fetch('/api/v1/director/valuation')).json();
        const convert = (n,c)=>c?.toUpperCase()===fx.currency ? n : n*fx.rates[c?.toUpperCase()]/fx.rates[fx.currency];
        const number = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
        const month = new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',timeZone:'Europe/Moscow'}).format(new Date());
        const examples = loaded.map(({account,p})=>{
            const units = Number(p.quantity);
            const forecast = Object.entries(p.annualPayouts.amounts).reduce((sum,[code,n])=>sum+convert(units*Number(n),code),0);
            const basis = Number(p.averagePrice)>0 ? convert(units*Number(p.averagePrice),p.currency) : NaN;
            return {id:account.id+'/'+(p.uid||p.figi),account:account.name,kind:p.kind,forecast,basis};
        }).filter(p=>Number.isFinite(p.forecast));
        const sample = examples.find(p=>p.forecast>0 && p.basis>0) ?? examples[0];
        if (!sample) throw Error('No position with a convertible payout calendar');
        const fmt = n => Number.isFinite(n) ? number.format(n) : '—';
        return {counts, id:sample.id, account:sample.account, kind:sample.kind,
            forecast: [fmt(sample.forecast),fmt(100*sample.forecast/sample.basis)]};
    }"""
    deadline = time.monotonic() + 390
    while True:
        ready = page.evaluate(read_calendar)
        if ready is not False:
            break
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise AssertionError("The broker returned positions but no payout calendar within 390 seconds")
        time.sleep(min(5, remaining))
    print("Instrument calendars loaded:", ready["counts"])
    if "id" not in ready:
        return
    page.reload(wait_until="domcontentloaded")
    table = page.get_by_role("table", name="Позиции портфеля "+ready["account"], exact=True)
    group = table.get_by_role("button",name=re.compile("Акции" if ready["kind"]=="share" else "Облигации"))
    group.click()
    for key in ("forecast",):
        for index,mode in enumerate(("amount","percent")):
            set_column_mode(table,key,mode)
            matches = table.locator("tr[data-position]").evaluate_all("""(rows,s)=>{
                const row = rows.find(r=>r.dataset.position===s.id);
                const cell = row?.querySelector('[data-column="'+s.key+'"]');
                return !!cell && (cell.querySelector('summary')??cell).textContent===s.expected;
            }""", {"id":ready["id"],"key":key,"expected":ready[key][index]})
            assert matches, f"Live {key} in {mode} mode must agree with verified broker inputs"
    print("Live forward payouts agree in both display modes")


def verify_november_roi(page, table):
    # Only sign counts and formula classifications may enter the release log.
    # Expand the tree using React clicks without scrolling live account names into logs.
    for _ in range(2):
        table.locator('tbody button[aria-expanded="false"]').evaluate_all("buttons=>buttons.forEach(b=>b.click())")
    results = table.evaluate("""async table => {
        const column = '[data-period-roi="2026-11"]';
        const rows = Array.from(table.querySelectorAll('tr[data-dynamics-row]'));
        const sign = n => n == null || !Number.isFinite(n) ? 'unknown' : n>0 ? 'positive' : n<0 ? 'negative' : 'zero';
        const signs = () => ({positive:0,negative:0,zero:0,unknown:0});
        const counts = {portfolio:signs(),group:signs(),position:signs(),total:signs()};
        const legacy = {priceSincePurchase:signs(),measuredPeriod:signs(),portfolioSincePurchase:signs(),noOpeningPortfolio:0,zeroValuationOnHeldSecurity:0};
        const audited = {portfolio:0, pricedSecurities:0, coveredSecurities:0, annualSecurities:0, twoDates:0, verifiedPositions:0, mismatch:0};
        const response = await fetch('/api/v1/director/tinvest/balances',{cache:'no-store'});
        if (!response.ok) throw Error('Cannot reconcile November ROI');
        const accounts = (await response.json()).items.filter(a=>a.origin==='broker' && a.asset_id!=='@skip');
        const numeric = n => n==null || !Number.isFinite(Number(n)) ? null : Number(n);
        const displayed = el => numeric(el?.getAttribute('data-roi-value'));
        const key = p => p.uid || p.figi || p.instrument;
        const value = p => numeric(p.valueRub) ?? (p.currency==='rub' && p.price!=null ? Number(p.quantity)*(Number(p.price)+Number(p.accrued??0)) : null);
        for (const row of rows) {
            const id = row.dataset.dynamicsRow;
            const kind = id.startsWith('cat-')?'portfolio':id.startsWith('[')?'group':id==='total'?'total':'position';
            const current = row.querySelector(column);
            if (current) counts[kind][sign(displayed(current))]++;
        }
        for (const a of accounts) {
            const observed = new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',timeZone:'Europe/Moscow'}).format(new Date(a.observed_at));
            const close = observed==='2026-11' ? a : a.month_ends?.['2026-11'];
            if (!close) continue;
            const prior = a.month_ends?.['2026-10'];
            if (!prior?.positions) legacy.noOpeningPortfolio++;
            const priced = (close.positions??[]).filter(p=>p.gainPercent!=null);
            let cost = 0, difference = 0;
            for (const p of priced) {
                const rub = value(p), growth = Number(p.gainPercent)/100;
                if (rub==null || growth<=-1 || !Number(p.price)) continue;
                const clean = rub*Number(p.price)/(Number(p.price)+Number(p.accrued??0));
                cost += clean/(1+growth);
                difference += clean-clean/(1+growth);
            }
            const oldRoot = priced.length===1 ? Number(priced[0].gainPercent) : cost>0 ? 100*difference/cost : null;
            legacy.portfolioSincePurchase[sign(oldRoot)]++;
            for (const pos of close.positions??[]) {
                if (!['share','bond','etf'].includes(pos.kind) || !(Number(pos.quantity)>0)) continue;
                const attached = r => r.instrument_key ? [pos.uid,pos.figi].includes(r.instrument_key)
                    : !!pos.ticker && r.ticker===pos.ticker && close.positions.filter(p=>p.ticker===pos.ticker).length===1;
                const receipts = (a.payouts??[]).filter(r=>r.month==='2026-11');
                const pay = receipts.filter(attached);
                const trades = (a.trades??[]).filter(r=>r.month==='2026-11' && attached(r));
                const opening = prior?.positions?.filter(p=>key(p)===key(pos)).map(value);
                const ending = value(pos);
                if (ending===0 && Number(pos.quantity)>0) legacy.zeroValuationOnHeldSecurity++;
                const covered = a.income_since?.slice(0,7)<='2026-11' || pay.length>0;
                if (opening && opening.every(v=>v!=null) && ending!=null && covered &&
                    !receipts.some(r=>!r.instrument_key && !r.ticker) && pay.every(r=>r.currency==='rub' && r.amount!=null) &&
                    trades.every(t=>t.currency==='rub')) {
                    const basis = opening.reduce((n,v)=>n+v,0)+trades.reduce((n,r)=>n+Number(r.purchases),0);
                    if (basis>0) {
                        const profit = pay.reduce((n,r)=>n+Number(r.amount),0);
                        legacy.measuredPeriod[sign(ending+profit+trades.reduce((n,r)=>n+Number(r.proceeds),0)-basis)]++;
                        continue;
                    }
                }
                legacy.priceSincePurchase[sign(numeric(pos.gainPercent))]++;
            }
            for (const p of close.positions??[]) {
                if (!['share','bond','etf'].includes(p.kind) || !(Number(p.quantity)>0 && value(p)>0)) continue;
                const itemRow = rows.find(r=>r.dataset.dynamicsRow===a.id+'/'+key(p));
                if (!itemRow) continue;
                const cell = itemRow.querySelector(column), roi = displayed(cell);
                audited.pricedSecurities++;
                if (roi!=null) audited.coveredSecurities++;
                if (displayed(itemRow.querySelector('[data-year-roi="2026"]'))!=null) audited.annualSecurities++;
                const unique = p.ticker && close.positions.filter(q=>q.ticker===p.ticker).length===1;
                const same = q => (!q.kind || q.kind===p.kind) && !(q.uid && p.uid && q.uid!==p.uid)
                    && !(q.figi && p.figi && q.figi!==p.figi) &&
                    ([q.uid,q.figi,q.instrument].some(s=>s && [p.uid,p.figi].includes(s)) ||
                     unique && [q.instrument,q.ticker].includes(p.ticker));
                const first = [];
                const record = (pos, at) => {
                    if (pos && value(pos)>0 && at) first.push({amount:value(pos),when:Date.parse(at),quantity:Number(pos.quantity)});
                };
                const openRow = prior?.positions?.find(same);
                if (openRow) record(openRow,prior.observed_at);
                const start = a.month_starts?.['2026-11'];
                if(start?.positions) record(start.positions.find(same),start.observed_at);
                for(const q of a.position_starts?.['2026-11']??[]) if(same(q)) record(q,q.observed_at);
                record(p,close.observed_at);
                first.sort((x,y)=>x.when-y.when);
                let opening = first[0];
                if (!opening || !Array.isArray(a.roi_flows)) continue;
                if (cell?.textContent.includes('с открытия позиции'))
                    opening = {amount:0,when:Date.parse('2026-11-01T00:00:00+03:00')-1,quantity:0};
                const stop = Date.parse(close.observed_at);
                if (opening.when>stop) continue;
                const window = a.roi_flows.filter(r=>Date.parse(r.at)>opening.when && Date.parse(r.at)<=stop);
                const linked = r=>r.instrument_key ? [p.uid,p.figi].includes(r.instrument_key) : unique && r.ticker===p.ticker;
                const own = window.filter(linked);
                if (own.some(r=>['transfer','cash_transfer'].includes(r.kind))) continue;
                const unknownTrade = window.some(r=>['buy','sell','transfer','cash_transfer'].includes(r.kind) && !r.instrument_key && !r.ticker);
                if (unknownTrade && opening.quantity!==Number(p.quantity)) continue;
                if (!a.roi_complete && Date.parse(a.roi_since)>opening.when) continue;
                let buys=0,sells=0,payments=0,valid=true;
                for (const r of own) {
                    if(!['payout','fee','buy','sell'].includes(r.kind)) continue;
                    const rub=numeric(r.amount_rub)??(r.currency==='rub'?numeric(r.amount):null);
                    if(rub===null) {valid=false; break;}
                    if(r.kind==='buy') buys+=Math.abs(rub);
                    else if(r.kind==='sell') sells+=Math.abs(rub);
                    else payments+=rub;
                }
                if (!valid || !(opening.amount+buys>0)) continue;
                const expected = 100*(value(p)+sells+payments-opening.amount-buys)/(opening.amount+buys);
                audited.verifiedPositions++;
                if (opening.when<stop) audited.twoDates++;
                if (roi===null || Math.abs(roi-expected)>0.0001) audited.mismatch++;
            }
            const row = rows.find(r=>r.dataset.dynamicsRow==='cat-'+a.id);
            const cell = row?.querySelector(column);
            if (!cell || !close.observed_at || !Array.isArray(a.roi_flows)) continue;
            const since = Date.parse(a.roi_since), to = Date.parse(close.observed_at);
            const periodStart = Date.parse('2026-11-01T00:00:00+03:00');
            let begin = prior?.observed_at ? prior : a.month_starts?.['2026-11'];
            if (!prior?.observed_at && a.roi_complete && since>=periodStart && since<=to)
                begin = {amount:0,observed_at:Math.max(since-1,periodStart-1)};
            if (!begin?.observed_at) continue;
            const from = typeof begin.observed_at==='number'?begin.observed_at:Date.parse(begin.observed_at);
            if (from>to || !Number.isFinite(since) || !a.roi_complete && since>from) continue;
            const inconsistent = snapshot => Number(snapshot.amount)===0 && snapshot.positions?.some(p=>(value(p)??0)>0);
            if (inconsistent(begin) || inconsistent(close)) continue;
            const flows = a.roi_flows.filter(f=>Date.parse(f.at)>from && Date.parse(f.at)<=to);
            const external = flows.filter(f=>['deposit','withdrawal'].includes(f.kind));
            const rub = f => numeric(f.amount_rub) ?? (f.currency==='rub' ? numeric(f.amount) : null);
            if (Number(begin.amount)<0 || flows.some(f=>['transfer','cash_transfer'].includes(f.kind)) ||
                external.some(f=>rub(f)==null)) continue;
            const inputs = external.filter(f=>f.kind==='deposit').reduce((n,f)=>n+Math.abs(rub(f)),0);
            const outputs = external.filter(f=>f.kind==='withdrawal').reduce((n,f)=>n+Math.abs(rub(f)),0);
            const invested = Number(begin.amount)+inputs;
            if (!(invested>0)) continue;
            const expected = 100*(Number(close.amount)+outputs-invested)/invested;
            audited.portfolio++;
            const seen = displayed(cell);
            if (seen==null || Math.abs(seen-expected)>0.0001) audited.mismatch++;
        }
        return {counts,legacy,audited};
    }""")
    print("November 2026 ROI by displayed row type:", results["counts"])
    print("Historical November calculation on held securities:", results["legacy"])
    print("November account ROI independent checks:", results["audited"])
    if not LIVE:
        assert results["counts"]["position"]["positive"] >= 1 and results["counts"]["position"]["negative"] >= 1
        assert results["audited"]["portfolio"] == 1
    assert results["audited"]["mismatch"] == 0, "November valuations and external cash flows disagree with the displayed ROI"


def locate_reported_balance(page):
    # Report only the meaning of the owner's queried figure; balances and transactions stay on the VPS.
    return page.evaluate(r"""async () => {
        const [balances, fx] = await Promise.all(
            ['/tinvest/balances', '/valuation'].map(async suffix => {
                const response = await fetch('/api/v1/director' + suffix, {cache:'no-store'});
                if (!response.ok) throw Error('Cannot verify reported amount');
                return response.json();
            }));
        const items = balances.items.filter(i => i.asset_id !== '@skip');
        const matches = new Set();
        const target = 37284;
        const renderMatch = n => Math.round(Math.abs(n)) === target;
        const month = new Intl.DateTimeFormat('sv-SE', {year:'numeric',month:'2-digit',timeZone:'Europe/Moscow'}).format(new Date());
        const previous = new Date(month + '-15T12:00:00Z');
        previous.setUTCMonth(previous.getUTCMonth()-1);
        const prev = previous.toISOString().slice(0,7);
        for (const el of document.querySelectorAll('main *')) {
            if (el.children.length || !el.checkVisibility() || !el.getClientRects().length) continue;
            const value = el.textContent.replace(/\s/g,'').replace(/[^\d,.+−-]/g,'').replace(',','.');
            if (!value || !renderMatch(Number(value.replace('−','-')))) continue;
            const article = el.closest('article');
            const title = article?.querySelector('h3')?.textContent;
            const scope = article ? items.filter(i=>i.name===title) : items;
            const role = article ? 'portfolio' : 'dashboard';
            let kind = 'other asset value', reference = null;
            if (el.closest('[data-goal-balance]')) {
                kind = 'linked goal balance';
                reference = Number(items.find(i=>i.id===el.closest('[data-goal-balance]').dataset.goalBalance)?.amount);
            } else if (el.closest('dd')) {
                const parent = el.closest('dd').parentElement;
                const label = parent.querySelector('dt [aria-label]')?.getAttribute('aria-label') ?? parent.querySelector('dt')?.textContent ?? '';
                if (/полная доходность/i.test(label)) {
                    kind = role + ' projected total return (' + (el.textContent.includes('%')?'percent':'amount') + ')';
                } else if (/прибыл|выплат|доход/i.test(label)) {
                    kind = role + ' cash payouts';
                    reference = scope.flatMap(i=>i.payouts??[]).filter(p=>p.month<=month).reduce(
                        (sum,p)=>sum+Number(p.amount)*fx.rates[p.currency?.toUpperCase()],0);
                } else if (/месяц/i.test(label)) {
                    kind = role + ' change since previous month';
                    if(scope.length && scope.every(i=>i.month_ends?.[prev]))
                        reference = scope.reduce((s,i)=>s+Number(i.amount)-Number(i.month_ends[prev].amount),0);
                }
            } else if (el.closest('[data-testid="portfolio-total"]')) {
                kind = 'total capital';
                reference = items.reduce((s,i)=>s+Number(i.amount),0);
            } else if (el.closest('[aria-label="Портфели"]') || article && el.closest('header')) {
                kind = 'account valuation';
                reference = Number(scope.find(i=>renderMatch(Number(i.amount)/fx.rates[fx.currency]))?.amount);
            } else if (el.closest('td[data-column]')) {
                kind = 'holdings column ' + el.closest('td').dataset.column;
            } else if (el.closest('table')) {
                kind = 'table ' + (el.closest('table').getAttribute('aria-label')?.startsWith('Динамика')?'period dynamics':'asset values');
            } else if (el.closest('[aria-label="Распределение активов"]')) kind = 'asset type allocation';
            const verified = reference!==null && Number.isFinite(reference)
                ? (renderMatch(reference/fx.rates[fx.currency]) ? 'matches source' : 'differs from source') : 'display only';
            matches.add(kind+' ('+verified+')');
        }
        return [...matches];
    }""")


def select_budget_month(page, month):
    picker = page.get_by_role("combobox", name="Месяц бюджета")
    if picker.is_visible():
        picker.select_option(label=month)
    else:
        page.get_by_role("button", name=f"Месяц {month}", exact=True).click()


def verify_live_portfolio_budget(page, november_year):
    from collections import defaultdict
    from decimal import Decimal
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
    from app.director.tinvest import BUDGET_CASH_TYPES

    # Reconcile settled ruble rows against the independent, paginated broker journal.
    # FX receipts are tested against their historical rates in the release database.
    month = f"{november_year}-11"
    params = {"since":month+"-01", "until":month+"-30", "offset":0}
    amounts = defaultdict(Decimal)
    unpriced = set()
    while True:
        result = page.request.get(SITE+"/api/v1/director/tinvest/overview",params=params)
        assert result.ok
        batch = result.json()
        accounts = {row["account_id"] for row in batch["accounts"]}
        for row in batch["items"]:
            if row["operation_type"] not in BUDGET_CASH_TYPES or row["account_id"] not in accounts:
                continue
            if row["amount"] is None:
                unpriced.update((row["account_id"], side) for side in ("in", "out"))
                continue
            amount = Decimal(str(row["amount"]))
            key = (row["account_id"], "in" if amount >= 0 else "out")
            if (row["currency"] or "").lower() == "rub":
                amounts[key] += abs(amount)
            else:
                unpriced.add(key)
        if not batch["has_more"]:
            break
        params["offset"] += len(batch["items"])
    visible = page.request.get(SITE+"/api/v1/director/tinvest/balances")
    assert visible.ok
    shown = {row["id"] for row in visible.json()["items"] if row["asset_id"] != "@skip"}
    checks = []
    for (account, side), value in amounts.items():
        if (account, side) in unpriced or "broker:"+account not in shown:
            continue
        checks.append([f"portfolio:{side}:broker:{account}", str(value)])
    page.wait_for_function("""checks => checks.every(([id, raw]) => {
        const cells = document.querySelector('tr[data-budget-row="'+CSS.escape(id)+'"]')?.cells;
        const expected = new Intl.NumberFormat('ru-RU',{ maximumFractionDigits:2 }).format(Number(raw));
        return cells?.[1]?.innerText.trim() === expected && cells?.[11]?.innerText.trim() === expected;
    })""",arg=checks)
    print("Ruble portfolio cash totals reconciled with settled broker journal",len(checks))


def verify_live_sms_sources(page):
    # An SMS may arrive between the two reads. Refresh once before reporting a mismatch.
    def pages(endpoint):
        rows = []
        while True:
            response = page.request.get(SITE + "/api/v1/director/sms/" + endpoint, params={"offset":len(rows)})
            assert response.ok, "Cannot verify SMS source coverage"
            batch = response.json()
            rows.extend(batch["items"])
            if not batch["has_more"]:
                return rows
            assert batch["items"], "SMS pagination failed to advance"

    def key(item, direction):
        if not item["counterparty"]:
            return ("operation", item["id"])
        # The API persists normalized display names and groups on their Unicode casefold.
        return (item["bank"], direction, item["counterparty_kind"], item["counterparty"].casefold())

    for attempt in range(2):
        history, sources = pages("recent"), pages("sources")
        expected = Counter(key(row, "incoming" if row["kopecks"] > 0 else "outgoing") for row in history)
        actual = {key(row,row["direction"]):row["count"] for row in sources}
        covered = actual == expected and len(sources) == len(expected)
        if covered or attempt == 1:
            break
    assert covered, "The SMS source list does not cover the received history"
    named = sum(row["type"] == "counterparty" and bool(row["counterparty"]) for row in sources)
    unnamed = sum(row["type"] == "operation" and not row["counterparty"] and row["count"] == 1 for row in sources)
    assert named + unnamed == len(sources), "Unexpected SMS source type"
    bank_count = len({row["bank"] for row in history})
    if history:
        table = page.get_by_role("table", name="Источники операций")
        expect(table).to_be_visible()
        editor = page.get_by_role("region", name="Категории операций и бюджета")
        choices = {}
        for flow in ("income","expense"):
            editor.get_by_label("Направление",exact=True).select_option(flow)
            options = editor.get_by_label("Категория",exact=True).locator("option").evaluate_all("options => options.map(o => o.value)")
            choices[flow] = {"own-transfer", *options}
        catalog = page.request.get(SITE+"/api/v1/director/sms/categories")
        assert catalog.ok
        records = catalog.json()["categories"]
        ids = {c["id"] for c in records}
        labels = {(c["flow"],c["title"].strip().casefold()) for c in records}
        for flow in ("income","expense"):
            editor.get_by_label("Направление",exact=True).select_option(flow)
            options = editor.get_by_label("Категория",exact=True).locator("option").evaluate_all(
                "nodes => nodes.map(o => [o.value,o.textContent])")
            assert all(not key or key in ids or (flow,title.strip().casefold()) not in labels
                       for key,title in options), "An existing budget category would be created twice"
        # Return only option ids; an assertion failure must not print an owner's row.
        visible = table.locator("tbody tr[data-source-type]").evaluate_all(
            """rows => rows.map(row => [row.dataset.direction, Array.from(row.querySelector('select').options, i=>i.value)])""")
        # Compare each actual server assignment with the rendered selected option by stable source identity.
        selected = table.locator("tbody tr[data-source-type]").evaluate_all("""rows => rows.map(row=>{
          const href=row.querySelector('a')?.href, params=href && new URL(href).searchParams;
          const key=params ? [params.get('bank'),row.dataset.direction,params.get('counterparty_kind'),params.get('counterparty')] : [row.dataset.operationId];
          return [key,row.querySelector('select').value];
        })""")
        assigned = {(tuple([s["id"]]) if s["type"]=="operation" else
                     (s["bank"],s["direction"],s["counterparty_kind"],s["counterparty"])):
                    (s["line_id"] or "") if s["type"]=="counterparty" or s["category_locked"] else "" for s in sources}
        assert all(assigned.get(tuple(identity)) == value for identity,value in selected), "Saved category differs from the visible selection"
        assert len(visible) == min(len(sources),50), "Unexpected SMS settings row count"
        assert all(choices["income" if direction == "incoming" else "expense"] == set(options)
                   for direction, options in visible), "Some available budget categories are missing from the sources"
    else:
        expect(page.get_by_text("Источники появятся после получения банковских SMS.")).to_be_visible()
    print("Owner SMS source coverage:", len(history), "events,", named, "named groups,",
          unnamed, "individual unnamed operations,", bank_count, "banks")


def verify_legacy_budget_assignment(page, width, event_id):
    # Restore the old budget format, while all SMS reads and writes go to the real preview API.
    assert not LIVE
    label, canonical = ("Зал", "gym") if width < 768 else ("Бассейн", "pool")
    with page.context.browser.new_context(storage_state={"cookies":page.context.cookies(), "origins":[]},
            ignore_https_errors=True, viewport={"width":width,"height":900}) as isolated:
        tab = isolated.new_page()
        tab.route("**/api/v1/sync/state", lambda route: route.fulfill(json={"keys":{}, "updated_at":None})
                  if route.request.method=="GET" else route.abort())
        tab.goto(SITE+"/settings#category-rules")
        field = tab.locator(f'tr[data-operation-id="{event_id}"] select')
        expect(field).to_be_enabled()
        tab.evaluate("""label => {
          const key="finance-budget-store", state=JSON.parse(localStorage.getItem(key));
          for (const year of state.years) {
            const rows=state.rowsByYear[year];
            rows.splice(rows.findIndex(r=>r.id==="expenses")+1,0,{
              id:"line-old-device", kind:"line", indent:1, label, months:Array(12).fill(100)
            });
          }
          localStorage.setItem(key,JSON.stringify(state));
        }""", label)
        tab.reload()
        expect(field.locator("option:checked")).to_have_text("Без категории")
        with tab.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/sms/sources")) as write:
            field.select_option(label=label)
        assert write.value.ok
        with tab.expect_response(lambda r:"/sms/sources?" in r.url):
            tab.locator("#category-rules").get_by_role("button",name="Обновить",exact=True).click()
        expect(field.locator("option:checked")).to_have_text(label)
        expect(field).to_have_value(canonical)
        nav = tab.get_by_role("navigation", name="Мобильная навигация" if width<768 else "Основные разделы", exact=True)
        nav.get_by_role("link",name="Операции",exact=True).click()
        expect(tab.locator(f'tr[data-event-id="{event_id}"] select')).to_have_value(canonical)
        nav.get_by_role("link",name="Настройки",exact=True).click()
        expect(field).to_have_value(canonical)
        tab.reload()
        expect(field.locator("option:checked")).to_have_text(label)
        # Chromium resolves the fixture domain to loopback. Its separate APIRequestContext does not.
        stored = tab.evaluate("""async id => {
          const res = await fetch('/api/v1/director/sms/sources?limit=100', {cache:'no-store'});
          if (!res.ok) throw Error('Cannot read confirmed fixture assignment');
          return (await res.json()).items.find(x => x.id === id)?.line_id;
        }""", event_id)
        assert stored == canonical, "Reloaded choice differs from the independent server read"
    print("Legacy budget category retained after refresh, navigation and full reload",width)


def verify_preview_sms_sources(page, width, device_token):
    # The signed device upload, owner GETs and owner PUTs all use the real isolated preview API.
    assert not LIVE
    base = "/api/v1/director/sms/"
    suffix = "Альфа" if width < 768 else "Бета"
    merchant, person = f"Магазин QA {suffix}", f"Получатель QA {suffix}"
    card = "1646"  # The fixture already uses this VTB card on a later date.
    month = "2025-01" if width < 768 else "2025-02"

    def event(day, amount, bank, kind=None, name=None):
        value = {"event_id":str(uuid4()), "bank":bank, "kopecks":amount,
                 "received_at":f"{month}-{day:02}T13:00:00+03:00"}
        if name:
            value.update(counterparty_kind=kind, counterparty=name)
        return value

    purchases = [event(d, -1100 - d, "vtb", "merchant", merchant) for d in (1,2,7)]
    purchases[1].update(card_suffix=card, balance_kopecks=12345)
    incoming = event(3, 2222, "tbank", "person", person)
    outgoing = event(4, -3333, "tbank", "person", person)
    single = event(5, -4444, "vtb")
    independent = event(6, -5555, "vtb")

    def deliver(*events):
        with httpx.Client(base_url="http://127.0.0.1:8081",
                          headers={"Authorization":"Bearer " + device_token}) as phone:
            for sms in events:
                phone.post(base + "events", json=sms).raise_for_status()

    similar = event(8, -8888, "vtb", "merchant", merchant + " Плюс")
    namesake = event(9, -9999, "vtb", "organization", merchant)
    deliver(*purchases[:2], incoming, outgoing, single, independent, similar, namesake)
    page.reload(wait_until="domcontentloaded")
    block = page.locator("#category-rules")
    table = block.get_by_role("table", name="Источники операций")
    rows = table.locator("tbody tr")
    shop = rows.filter(has=page.get_by_text(merchant, exact=True)).filter(has=page.get_by_text("Списание · Магазин", exact=True))
    receive = table.locator('[data-direction=incoming]').filter(has_text=person)
    send = table.locator('[data-direction=outgoing]').filter(has_text=person)
    unnamed = table.locator(f'tr[data-operation-id="{single["event_id"]}"]')
    second_unnamed = table.locator(f'tr[data-operation-id="{independent["event_id"]}"]')
    expect(shop).to_have_count(1)
    expect(shop).to_contain_text(card)
    expect(receive).to_have_count(1)
    expect(send).to_have_count(1)
    expect(unnamed).to_contain_text("Без имени")
    expect(second_unnamed).to_be_visible()
    assert block.evaluate("el => document.documentElement.scrollWidth <= innerWidth + 1"), "Settings overflows the viewport"

    editor = page.get_by_role("region", name="Категории операций и бюджета")
    title = f"Категория из настроек QA {width}"
    editor.get_by_label("Название категории").fill(title)
    with page.expect_response(lambda r: r.request.method == "POST" and r.url.endswith("/sms/categories")) as created:
        editor.get_by_role("button", name="Добавить категорию").click()
    assert created.value.ok
    custom = created.value.json()["id"]
    expect(shop.locator(f'option[value="{custom}"]')).to_have_text(title)
    expect(send.locator(f'option[value="{custom}"]')).to_have_count(1)
    expect(receive.locator(f'option[value="{custom}"]')).to_have_count(0)
    for row in (shop, send, receive, unnamed):
        expect(row.locator('option[value="own-transfer"]')).to_have_count(1)

    verify_legacy_budget_assignment(page, width, single["event_id"])

    def choose(row, value):
        with page.expect_response(lambda r: r.request.method == "PUT" and r.url.endswith("/sms/sources")) as saved:
            row.get_by_role("combobox").select_option(value)
        assert saved.value.ok

    expect(shop.locator('option[value=""]')).to_have_text("Без категории")
    choose(shop, custom)
    block.get_by_label("Банк источника").select_option("tbank")
    block.get_by_label("Направление операции").select_option("incoming")
    block.get_by_label("Поиск источников").fill(person)
    block.get_by_role("button", name="Найти", exact=True).click()
    expect(rows).to_have_count(1)
    choose(receive, "income-extra")
    block.get_by_label("Направление операции").select_option("outgoing")
    choose(send, "own-transfer")
    block.get_by_label("Банк источника").select_option("")
    block.get_by_label("Направление операции").select_option("")
    block.get_by_label("Поиск источников").fill("")
    block.get_by_role("button", name="Найти", exact=True).click()
    choose(unnamed, "transport")
    page.reload(wait_until="domcontentloaded")
    expect(shop.get_by_role("combobox")).to_have_value(custom)
    expect(receive.get_by_role("combobox")).to_have_value("income-extra")
    expect(send.get_by_role("combobox")).to_have_value("own-transfer")
    expect(unnamed.get_by_role("combobox")).to_have_value("transport")

    operations = shop.get_by_role("link", name=re.compile(r"[Оо]перации \(2\)$"))
    expect(operations).to_have_attribute("href", re.compile("counterparty_kind=merchant"))
    operations.click()
    history = page.get_by_role("table",name="Операции по SMS")
    expect(history.locator("tbody tr")).to_have_count(2)
    expect(history).to_contain_text(merchant)
    for purchase in purchases[:2]:
        current = history.locator(f'tr[data-event-id="{purchase["event_id"]}"] select')
        expect(current).to_have_value(custom)
        expect(current.locator("option:checked")).to_have_text(title)
    manual = history.locator(f'tr[data-event-id="{purchases[0]["event_id"]}"]')
    with page.expect_response(lambda r: r.request.method == "PUT" and r.url.endswith("/category")) as locked:
        manual.get_by_role("combobox").select_option("restaurants")
    assert locked.value.ok
    page.get_by_role("link",name="Все источники").click()
    expect(history.locator(f'tr[data-event-id="{namesake["event_id"]}"]')).to_be_visible()
    page.goto(SITE + "/settings#category-rules",wait_until="domcontentloaded")
    choose(shop, "food")
    deliver(purchases[0], purchases[2])

    def read_preview_items(endpoint, params):
        # Only Chromium uses the preview hostname override. Read within the authenticated tab.
        return page.evaluate("""async ({path, params}) => {
            const response = await fetch(path + '?' + new URLSearchParams(params),
                {cache:'no-store', credentials:'same-origin'});
            if (!response.ok) throw Error('Preview SMS check ' + path + ' returned HTTP ' + response.status);
            return (await response.json()).items;
        }""", {"path":base + endpoint, "params":params})

    recent = read_preview_items("recent", {"since":month+"-01","until":month+"-28"})
    classified = {x["id"]:(x["line_id"],x["category_locked"]) for x in recent}
    assert len(classified) == 9
    for item, line, locked_status in (
        (purchases[0], "restaurants", True), (purchases[1], "food", False), (purchases[2], "food", False),
        (incoming, "income-extra", False), (outgoing, "own-transfer", False),
        (single, "transport", True), (independent, None, False),
        (similar, None, False), (namesake, None, False),
    ):
        assert classified[item["event_id"]] == (line,locked_status)
    facts = {i["category"]:i["kopecks"] for i in read_preview_items("budget-fact", {"month":month})}
    assert facts.get("food") == abs(purchases[1]["kopecks"] + purchases[2]["kopecks"])
    assert facts.get("restaurants") == abs(purchases[0]["kopecks"])
    assert facts.get("income-extra") == incoming["kopecks"] and "own-transfer" not in facts
    page.reload(wait_until="domcontentloaded")
    expect(shop.get_by_role("combobox")).to_have_value("food")
    print("SMS merchants, transfer directions, unnamed operations, custom category, replay and manual lock verified", width)


def verify(context, width):
    page = context.new_page()
    page.set_default_timeout(25000)
    page.goto(SITE, wait_until="domcontentloaded")
    assert page.get_by_role("link", name="Войти через Telegram").is_visible()
    if LIVE:
        token = secrets.token_urlsafe(32)
        proof = hashlib.sha256(token.encode()).hexdigest()
        # The browser credential stays in process memory. Only its digest reaches the VPS.
        cmd = """sudo -n docker exec -i "$(sudo -n docker ps -q --filter label=com.docker.compose.project=wealth --filter label=com.docker.compose.service=api)" python -c 'from app.director.sessions import authorize; import sys; authorize(sys.stdin.readline().strip(),"browser",10)'"""
        subprocess.run(["ssh","wealth-target",cmd], input=proof+"\n", text=True, check=True)
        context.add_cookies([{"name":"__Host-wealth-session","value":token,"url":SITE,
                              "secure":True,"httpOnly":True,"sameSite":"Strict"}])
        # The live browser only reads owner data. No real data enters artifacts.
        context.route("**/*", lambda route: route.continue_() if route.request.method in {"GET","HEAD","OPTIONS"}
                   or route.request.url.endswith("/session/refresh") else route.abort())
        page.goto(SITE, wait_until="domcontentloaded")
    else:
        with httpx.Client(base_url="http://127.0.0.1:8081") as api:
            reply = api.post("/api/v1/session/ticket",headers={"Authorization":"Bearer "+os.environ["WEALTH_BOT_KEY"]})
            reply.raise_for_status()
            link = reply.json()["reply"].split("https://",1)[1]
        page.goto("https://"+link, wait_until="domcontentloaded")

    panel = page.get_by_role("region", name="Банковские SMS")
    expect(panel).to_have_count(0)
    nav = page.get_by_role("navigation", name="Мобильная навигация" if width < 768 else "Основные разделы", exact=True)
    nav.get_by_role("link",name="Настройки",exact=True).click()
    expect(panel).to_be_visible()
    pair = panel.get_by_role("link", name="Привязать телефон", exact=True)
    download = page.get_by_role("region", name="Wealth SMS для Android", exact=True).get_by_role("link",name=re.compile("Скачать APK"))
    linked_status = panel.get_by_text("Телефон привязан", exact=True)
    status_path = "/api/v1/director/sms/status"
    if LIVE:
        linked = page.evaluate("""async path => {
            const r = await fetch(path, {cache:'no-store'});
            if (!r.ok) throw Error('Cannot verify phone status');
            return (await r.json()).linked;
        }""", status_path)
        assert type(linked) is bool
        print("Owner phone pairing verified:", "linked" if linked else "unlinked")
    else:
        linked = False
    if not linked:
        expect(pair).to_be_visible()
        expect(download).to_be_visible()
        assert download.get_attribute("href") == "/downloads/wealth-sms.apk"

    if not LIVE:
        pair.click()
        page.get_by_role("button", name="Привязать телефон", exact=True).click()
        result = page.locator("#result")
        expect(result).to_contain_text("Код на 10 минут")
        code = result.inner_text().split(": ", 1)[1]
        page.get_by_role("link", name="Wealth", exact=True).click()
        nav.get_by_role("link",name="Настройки",exact=True).click()
        # A pending code must not count as a linked phone.
        expect(pair).to_be_visible()
        response = httpx.post("http://127.0.0.1:8081/api/v1/director/sms/pair", json={"code":code})
        assert response.is_success
        device_token = response.json()["token"]
        linked = True

    if linked:
        expect(linked_status).to_be_visible(timeout=25000)
        linked_status.scroll_into_view_if_needed()
        expect(linked_status).to_be_in_viewport(ratio=1)
        expect(pair).to_have_count(0)
        expect(download).to_be_visible()
        expect(panel.get_by_role("link", name="Посмотреть операции")).to_be_visible()
        if not LIVE:
            Path("ui-evidence").mkdir(exist_ok=True)
            page.screenshot(path=f"ui-evidence/linked-settings-{width}.png")
    nav = page.get_by_role("navigation", name="Мобильная навигация" if width < 768 else "Основные разделы", exact=True)
    if not LIVE:
        # Warm a confirmed balance, then hold its next refresh across navigation.
        expect(page.get_by_role("region",name="Учёт счетов в активах").get_by_role("status")).to_have_count(0)
        page.evaluate("""() => {
          const request = window.fetch.bind(window);
          const gate = new Promise(resolve => { window.releaseBalances = resolve; });
          window.fetch = async (input, init) => {
            if (String(input).endsWith('/tinvest/balances')) await gate;
            return request(input, init);
          };
          window.dispatchEvent(new Event("wealth-synchronization"));
        }""")
    nav.get_by_role("link",name="Активы",exact=True).click()
    expect(panel).to_have_count(0)
    expect(nav.get_by_role("link",name="Парсинг")).to_have_count(0)
    bank = page.get_by_role("region",name="Портфели")
    expect(bank).to_be_visible()
    bank.get_by_text("Поиск и фильтры").click()
    expect(bank.get_by_role("searchbox")).to_be_visible()
    if not LIVE:
        search = bank.get_by_role("searchbox")
        expect(bank.get_by_role("status")).to_have_count(0)
        search.fill("машину")
        expect(bank.get_by_text("На машину", exact=True).first).to_be_visible()
        page.evaluate("() => window.releaseBalances()")
        expect(bank.get_by_role("status")).to_have_count(0)
        expect(search).to_have_value("машину")
        expect(bank.get_by_text("На машину", exact=True).first).to_be_visible()
        search.fill("")
    account_flags = page.evaluate("""async () => {
        const result=await fetch('/api/v1/director/tinvest/balances'); if(!result.ok) throw Error('Cannot read balances');
        const {items}=await result.json();const brokers=items.filter(a=>a.origin==='broker');
        return [brokers.filter(a=>a.account_type==='ACCOUNT_TYPE_TINKOFF_IIS'||a.name.toLowerCase().includes('иис')).length,
          brokers.filter(a=>a.name.toLowerCase().trim()==='на машину').length,items.filter(a=>a.origin==='vtb').length,items.filter(a=>a.origin==='tbank').length];
    }""")
    assert page.evaluate("""async () => {
      const {items}=await (await fetch('/api/v1/director/tinvest/balances')).json();
      return !items.some(i=>i.id==='vtb:1646') && items.filter(i=>i.id==='vtb:2674').length<=1;
    }""")
    if not LIVE:
        assert account_flags[2] == 1
    print("Counts for mortgage, car, VTB, T-Bank", account_flags)
    coverage=page.evaluate("""async () => {
        const {items}=await (await fetch('/api/v1/director/tinvest/balances')).json();
        return {accounts:items.filter(i=>i.origin==='broker').length,
                namedForCar:items.filter(i=>i.origin==='broker' && /машин|авто/i.test(i.name)).length,
                targetsShown:document.querySelectorAll('[data-goal-source]').length};
    }""")
    print("Goal coverage",coverage)
    verified=page.evaluate("""async () => {
      const {items}=await (await fetch('/api/v1/director/tinvest/balances')).json();
      const fx = await (await fetch('/api/v1/director/valuation')).json();
      const rate = fx.rates[fx.currency];
      if (!(rate > 0)) throw Error('No reporting currency rate');
      const fmt = new Intl.NumberFormat('ru-RU', {style:'currency', currency:fx.currency,
        maximumFractionDigits:fx.currency==='RUB' ? 0 : 2});
      const byId = new Map(items.map(i => [i.id, fmt.format(Number(i.amount) / rate)]));
      const balances=Array.from(document.querySelectorAll('[data-goal-balance]'));
      return {sources:new Set(balances.map(e=>e.dataset.goalBalance)).size,
        correct:balances.every(e=>e.textContent.trim()===byId.get(e.dataset.goalBalance))};
    }""")
    assert verified["correct"]
    print("Distinct goal balances matched to bank valuations:",verified["sources"])
    if account_flags[:2]==[1,1]:
        expect(page.locator("[data-goal-source]").first).to_be_attached()
        assert page.locator("[data-goal-source]").evaluate_all("(nodes)=>new Set(nodes.map(n=>n.dataset.goalSource)).size") >= 2
    if not LIVE:
        expect(page.get_by_test_id("portfolio-total")).to_have_text(re.compile(r"50\s*000\s*₽"))
        expect(page.get_by_role("button",name=re.compile("Изменить цель .*ипотек",re.I)).first).to_be_attached()
        expect(page.get_by_role("button",name=re.compile("Изменить цель .*машин",re.I)).first).to_be_attached()
    expect(page.get_by_role("combobox",name=re.compile("Счёт цели"))).to_have_count(0)
    expect(page.get_by_role("region", name="Категории из подключённых счетов")).to_have_count(0)
    expect(bank.get_by_role("img",name=re.compile("Остатки по счетам"))).to_be_visible()
    expect(bank.get_by_role("combobox",name=re.compile("^Учёт "))).to_have_count(0)
    expect(page.get_by_test_id("capital-breakdown")).to_have_count(0)
    expect(page.get_by_role("heading",name="Активы и пассивы")).to_be_visible()
    expect(page.get_by_role("button",name="Добавить портфель",exact=True)).to_be_visible()
    page.get_by_role("button",name=re.compile("Финансовый план")).click()
    plan=page.get_by_role("region",name="Покупки и продажи")
    if LIVE:
        expect(plan.get_by_text("Загрузка…")).to_have_count(0)
        expect(plan.get_by_role("alert")).to_have_count(0)
    else:
        month="2028-01"
        def advisor(text, event_id=None):
            response=httpx.post("http://127.0.0.1:8081/api/v1/director/message",
                                headers={"Authorization":"Bearer "+os.environ["WEALTH_BOT_KEY"]},
                                json={"text":text,"event_id":event_id or str(uuid4())})
            response.raise_for_status()
            return response.json()["items"]
        buy=f"Финплан {month} покупка 1500 QA-{width}"
        event_id=str(uuid4())
        advisor(buy,event_id)
        advisor(buy,event_id)
        advisor(f"Финплан {month} продажа 350 QA-{width}")
        plan.get_by_label("Месяц").fill(month)
        rows=plan.get_by_role("row").filter(has_text=f"QA-{width}")
        expect(rows).to_have_count(2)
        expect(rows.filter(has_text="покупка")).to_contain_text(re.compile(r"1\s*500"))
        expect(rows.filter(has_text="продажа")).to_contain_text("350")
        advisor(f"Финплан {month} продажа 0 QA-{width}")
        plan.get_by_role("button",name="Обновить план").click()
        expect(rows).to_have_count(1)
    page.get_by_role("button",name="Расчёт стоимости через год",exact=True).click()
    expect(page.get_by_text("Сценарий для сравнения цены покупки", exact=False)).to_be_visible()
    page.get_by_role("button",name="Покупки и продажи",exact=True).click()
    expect(plan).to_be_visible()
    page.get_by_role("button",name="Закрыть финансовый план").click()
    if LIVE:
        check_compact_overview(page)
        if page.get_by_role("img", name=re.compile("^Распределение портфеля")).count():
            history = page.get_by_role("region", name="Динамика стоимости портфеля")
            expect(history.get_by_role("group", name="Масштаб графика")).to_be_visible()
            expect(history.get_by_role("button", name="Цена активов")).to_be_visible()
        median = page.get_by_test_id("annual-median")
        expect(median).to_be_visible()
        covered = int(median.get_attribute("data-covered"))
        eligible = int(median.get_attribute("data-eligible"))
        assert 0 <= covered <= eligible
        assert ("%" in median.inner_text()) == (covered > 0)
        print("Annualized return coverage:", covered, "of", eligible)
        reconciliation = page.evaluate("""async () => {
            const {items, confirmed_categories} = await (await fetch('/api/v1/director/tinvest/balances')).json();
            const categories = JSON.parse(localStorage.getItem('finance-portfolio') || '{}').categories || [];
            const independent = categories.some(c => confirmed_categories.includes(c.id) || c.items.some(i => i.enteredByOwner));
            const total = items.filter(s => s.asset_id !== '@skip').reduce((n,s)=>n+Number(s.amount),0);
            const fx=await (await fetch('/api/v1/director/valuation')).json();
            if(fx.rates.RUB!==1) throw Error('No RUB reference rate');
            console.info('Reporting rates',fx.date,Object.keys(fx.rates).length);
            return {independent, rateDate:fx.date, rateCount:Object.keys(fx.rates).length, stale:fx.stale, expected: new Intl.NumberFormat('ru-RU', {style:'currency',currency:fx.currency,
                    maximumFractionDigits:fx.currency==='RUB'?0:2}).format(total/fx.rates[fx.currency])};
        }""")
        verify_linked_goal(page)
        print("Reported 37 284 on current assets dashboard:", locate_reported_balance(page) or "no current match")
        print("Reference rates on VPS:",reconciliation["rateDate"],"currencies",reconciliation["rateCount"],"fallback",reconciliation["stale"])
        if not reconciliation["independent"]:
            total = page.get_by_test_id("portfolio-total")
            expect(total).to_be_visible()
            # Locale formatting may use no-break spaces for currency and digit groups.
            assert "".join(total.inner_text().split()) == "".join(reconciliation["expected"].split())
            print("Live assets agree with the included account balances")
        from wealth_startup_check import verify_live_opening
        verify_live_opening(context, SITE, width)
        verify_live_calendar(page)
        from wealth_position_live_check import check_monthly_performance
        check_monthly_performance(page)
        print("T-Bank SMS present:", page.evaluate("""async()=>{const r=await fetch('/api/v1/director/sms/recent?bank=tbank');
            if(!r.ok) throw Error('SMS history unavailable');return (await r.json()).items.length>0}"""))
    if not LIVE:
        allocation = page.get_by_role("region", name="Распределение активов")
        bonds = allocation.locator("details").filter(has=page.locator("summary", has_text="Облигации"))
        expect(bonds.locator("summary").first).to_contain_text(re.compile(r"30\s*000"))
        bonds.locator("summary").first.click()
        bonds.locator("details summary").first.click()
        expect(bonds.get_by_text("Брокер передал только общую оценку.", exact=True).first).to_be_visible()
        bank.screenshot(path=f"ui-evidence/accounts-{width}.png")
    dynamics = page.get_by_role("region",name="Динамика активов",exact=True)
    goals = page.get_by_role("region", name="Финансовые цели", exact=True)
    expect(goals).to_be_visible()
    expect(goals.get_by_role("searchbox", include_hidden=True)).to_have_count(0)
    expect(dynamics.get_by_text("Как считается ROI", exact=True)).to_have_count(0)
    filter_toggle = dynamics.locator("summary").filter(has_text="Фильтры").first
    filter_toggle.click()
    toolbar = dynamics.get_by_role("group", name="Поиск и фильтры динамики")
    expect(toolbar.get_by_role("searchbox")).to_be_visible()
    expect(toolbar.get_by_label("Фильтр по стоимости")).to_be_visible()
    expect(toolbar.get_by_label("Сортировка по активам")).to_be_visible()
    expect(dynamics.get_by_text(re.compile("^Стоимость активов ·"))).to_have_count(0)
    table = dynamics.get_by_role("table", name="Динамика по периодам")
    toolbar.get_by_role("searchbox").fill("qa-no-match-87e16ab0")
    expect(table.locator("tbody tr")).to_have_count(0)
    toolbar.get_by_role("searchbox").fill("")
    filter_toggle.click()
    expect(table.locator("tbody tr").first).to_be_visible()
    legend = dynamics.get_by_role("list", name="Состав распределения")
    expect(legend).to_be_attached()
    assert legend.evaluate("node => node.scrollHeight <= node.clientHeight + 1")
    if width == 390:
        verify_sticky_ledger(page, dynamics.get_by_role("region",name="Прокрутка динамики активов"), dynamics.locator(".wealth-dynamics-tools"))
    periods = dynamics.locator("button[data-column-id]")
    expect(periods.first).to_have_css("text-align", "center")
    periods.first.click()
    expect(periods.first).to_have_attribute("aria-pressed","true")
    expect(dynamics.get_by_role("button",name=re.compile("(Скрыть|Показать) (генерацию прибыли|рентабельность)"))).to_have_count(0)
    assert table.locator("tbody tr").evaluate_all("rows=>rows.length>0 && rows.every(row=>row.querySelector('[data-year-roi]'))")
    if LIVE:
        verify_november_roi(page, table)
    if not LIVE:
        dynamics.screenshot(path=f"ui-evidence/dynamics-{width}.png")
        verify_asset_tables(page, width)
        from wealth_position_check import verify_position_results
        verify_position_results(page,width)
    nav.get_by_role("link",name="Прогноз",exact=True).click()
    expect(page.get_by_role("heading",name="Прогноз",exact=True)).to_be_visible()
    workspace = page.get_by_role("region", name="Сценарии прогноза")
    expect(workspace.get_by_role("heading", name="Мои сценарии")).to_be_visible()
    assert page.evaluate("""async () => {
        const r = await fetch('/api/v1/director/forecasts', {cache:'no-store'});
        return r.ok && Array.isArray(await r.json());
    }""")
    if not LIVE:
        terms = dict(name=f"Ипотека QA {width}", kind="mortgage", event="2031-07-01",
                     amount=20000000, annual_rate=20, years=20, down=0)
        import json
        command = {"event_id":str(uuid4()), "text":"Прогноз "+json.dumps(terms,ensure_ascii=False)}
        with httpx.Client(base_url="http://127.0.0.1:8081", headers={"Authorization":"Bearer "+os.environ["WEALTH_BOT_KEY"]}) as fixture:
            saved = fixture.post("/api/v1/director/message", json=command)
            assert saved.is_success and saved.json()["end"] == "2041-07-01"
            assert fixture.post("/api/v1/director/message",json=command).json()["id"] == saved.json()["id"]
        page.goto(SITE+saved.json()["url"])
        expect(workspace.get_by_role("table",name="Активы",exact=True)).to_contain_text("01.07.2041")
        for scale in ["6","36","60","12"]:
            workspace.get_by_label("Шаг активов").select_option(scale)
        workspace.get_by_label("Период бюджета").select_option(index=4)
        expect(workspace.get_by_role("table",name="Месячный бюджет",exact=True)).to_contain_text("2031")
        workspace.get_by_role("button",name="+ Новый сценарий",exact=True).click()
        workspace.get_by_label("Название сценария").fill(f"Покупка QA {width}")
        workspace.locator("select[name=kind]").select_option("purchase")
        workspace.get_by_label("Дата изменения").fill("2032-07-01")
        workspace.get_by_label("Цена покупки, ₽",exact=True).fill("20000000")
        workspace.get_by_label("Портфель оплаты",exact=True).select_option("broker:qa-car")
        workspace.get_by_label("Изменение цены актива после покупки, % в год").fill("2")
        workspace.get_by_role("button",name="Сохранить сценарий").click()
        expect(workspace.get_by_role("button", name=f"Покупка QA {width}",exact=True)).to_have_attribute("aria-pressed","true")
        workspace.get_by_role("button",name="Сравнить сценарии",exact=True).click()
        expect(workspace.get_by_role("table",name="Активы",exact=True)).to_contain_text(terms["name"])
        expect(workspace.get_by_role("table",name="Месячный бюджет",exact=True)).to_contain_text(f"Покупка QA {width}")
        summary = workspace.get_by_role("region",name="Сравнение на дату")
        summary.get_by_role("button", name="Сделка · 07.2031").click()
        expect(summary.get_by_label("На конец периода")).to_have_value("2031-07-31")
        summary.get_by_role("button", name="Сделка · 07.2032").click()
        expect(summary.get_by_role("row").filter(has_text="Портфель оплаты")).to_contain_text("На машину")
        expect(summary.get_by_role("row").filter(has_text="Максимальная нехватка")).to_contain_text("01.07.2032")
        workspace.get_by_text("Доходность портфелей и распределение бюджета",exact=True).click()
        workspace.get_by_label("На машину · % в год",exact=True).fill("8")
        with page.expect_response(lambda r:r.url.endswith("/forecasts/assumptions") and r.request.method=="PATCH") as prefs:
            workspace.get_by_role("button",name="Сохранить допущения").click()
        assert prefs.value.ok
        expect(summary.get_by_role("table",name="Показатели сценариев")).to_be_visible()
        workspace.get_by_role("region",name="Активы",exact=True).get_by_role("checkbox",name="Разница",exact=False).check()
        workspace.get_by_role("button",name=terms["name"],exact=True).click()
        page.reload()
        expect(workspace.get_by_role("table",name="Активы",exact=True)).to_contain_text("01.07.2041")
    preview = page.get_by_role("region", name="Когда покупать")
    for label, value in [("Деньги на старте, ₽","100000"), ("Доходы минус расходы в месяц, ₽","0"),
                         ("Цена покупки, ₽","60000"), ("Содержание в месяц, ₽","1000"), ("Отложить на месяцев","6")]:
        preview.get_by_label(label, exact=True).fill(value)
    for title, cash, capital in [("Без покупки","100","100"),("Купить сейчас","28","88"),("Купить позже","34","94")]:
        result = preview.locator("article").filter(has=page.get_by_role("heading",name=title,exact=True))
        expect(result.locator("dd").nth(0)).to_have_text(re.compile(cash+r"\s*000\s*₽"))
        expect(result.locator("dd").nth(1)).to_have_text(re.compile(capital+r"\s*000\s*₽"))
    print("Purchase timing scenarios verified",width)
    nav.get_by_role("link",name="Бюджет",exact=True).click()
    fact=page.get_by_role("region",name="Факт из операций")
    expect(fact).to_have_count(0)
    with page.expect_response(lambda r: "/sms/budget-fact?" in r.url) as paid:
        page.reload(wait_until="domcontentloaded")
    assert paid.value.ok
    # Reconcile the selected month on the owner domain without writing or logging personal data.
    selected_month = paid.value.url.split("month=", 1)[1][:7]
    from calendar import monthrange
    year, month_number = map(int, selected_month.split("-"))
    last_day = monthrange(year, month_number)[1]
    def reconcile_month():
        from collections import Counter
        operations = Counter()
        counts = Counter()
        offset = 0
        while True:
            batch = page.evaluate("""async params => {
                const res = await fetch('/api/v1/director/sms/recent?' + new URLSearchParams(params), {cache:'no-store'});
                if (!res.ok) throw Error('Cannot read monthly history');
                return res.json();
            }""", {"since":selected_month+"-01","until":f"{selected_month}-{last_day:02}","offset":str(offset)})
            for item in batch["items"]:
                if item["line_id"] == "own-transfer":
                    continue
                incoming = item["kopecks"] > 0
                line = item["line_id"] or ("inc-unmapped" if incoming else "exp-unmapped")
                operations[line] += abs(item["kopecks"])
                counts[line] += 1
            if not batch["has_more"]:
                break
            offset += len(batch["items"])
        response = page.evaluate("""async url => {
            const res = await fetch(url,{cache:'no-store'});
            if (!res.ok) throw Error('Cannot read monthly budget fact');
            return res.json();
        }""", paid.value.url)
        balance = page.locator('tr[data-budget-row="budget:balance"] td').nth(1)
        net = sum(item["kopecks"] * (1 if item["incoming"] else -1) for item in response["items"])
        expect(balance).to_have_text(page.evaluate("n => new Intl.NumberFormat('ru-RU', {maximumFractionDigits:2}).format(n/100)",net))
        observed, observed_counts = Counter(), Counter()
        for row in response["items"]:
            line = row["category"] or ("inc-unmapped" if row["incoming"] else "exp-unmapped")
            observed[line] += row["kopecks"]
            observed_counts[line] += row["count"]
        return operations, counts == observed_counts and operations == observed
    operations, matches = reconcile_month()
    if not matches:
        operations, matches = reconcile_month()
    assert matches, "Monthly category amounts or counts differ between SMS history and budget"
    for line, kopecks in operations.items():
        row = page.locator(f'tr[data-budget-row="{line}"]')
        expect(row.locator("td").nth(1)).to_have_text(page.evaluate("(v)=>(v/100).toLocaleString('ru-RU')", kopecks))
    # Independently reconcile every loaded month/category with the raw paginated ledger.
    # Return only counters, so live financial values never enter the release log.
    def audit_history():
        return page.evaluate("""async () => {
            const read = async path => {const res=await fetch('/api/v1/director/sms/'+path,{cache:'no-store'});
                if(!res.ok) throw Error('Cannot reconcile budget history'); return res.json();};
            const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit'});
            const ledger=new Map();
            let offset=0;
            for(;;){
                const batch=await read('recent?offset='+offset);
                for(const op of batch.items){
                    if(op.line_id==='own-transfer')continue;
                    const month=today.format(new Date(op.received_at));
                    const key=JSON.stringify([month,op.line_id||(op.kopecks>0?'inc-unmapped':'exp-unmapped'),op.kopecks>0]);
                    ledger.set(key,(ledger.get(key)||0)+Math.abs(op.kopecks));
                }
                if(!batch.has_more)break;
                offset+=batch.items.length;
            }
            const {months}=await read('budget-fact?history=true&month='+today.format(new Date()));
            let errors=0, cells=0;
            for(const [month,rows] of Object.entries(months)) for(const r of rows){
                const key=JSON.stringify([month,r.category,r.incoming]);
                if(ledger.get(key)!==r.kopecks)errors++;
                ledger.delete(key); cells++;
            }
            return [Object.keys(months).length,cells,errors+ledger.size];
        }""")
    audit=audit_history()
    if audit[2]: audit=audit_history()
    assert audit[2]==0, "A monthly budget category differs from the operations ledger"
    print("Whole ledger reconciliation: months, category totals, mismatches",audit)
    summary = page.locator("header").filter(has=page.get_by_role("heading",name="БЮДЖЕТ И ПОТОКИ"))
    for key,title in [("income","Общий доход"),("expenses","Общие расходы"),("budget:balance","Чистый поток (дельта)")]:
        record = page.locator(f'tr[data-budget-row="{key}"]')
        index = (month_number-2)%12
        displayed = record.locator("td").nth(1).inner_text()
        expect(record.locator("td").nth(2+index)).to_have_text(displayed)
        card_value = summary.get_by_text(title,exact=True).locator("../..").locator("p.font-mono")
        expect(card_value).to_have_text(displayed + " ₽")
    print("Monthly SMS history and displayed budget categories reconciled", width)
    if not LIVE:
        # The last verified figures remain visible on both tabs during a slow refresh.
        balance = page.locator('tr[data-budget-row="budget:balance"] td').nth(1)
        confirmed_balance = balance.inner_text()
        nav.get_by_role("link",name="Активы",exact=True).click()
        confirmed_assets = page.get_by_test_id("portfolio-total").inner_text()
        page.evaluate("""() => {
            const original = window.fetch;
            const gate = new Promise(resolve => window.resumeDashboardRead = resolve);
            window.fetch = async (...args) => {
                const path = String(args[0]);
                if (path.includes("tinvest/balances") || path.includes("sms/budget-fact")) await gate;
                return original(...args);
            };
            window.dispatchEvent(new Event("wealth-synchronization"));
        }""")
        try:
            nav.get_by_role("link",name="Бюджет",exact=True).click()
            expect(balance).to_have_text(confirmed_balance)
            nav.get_by_role("link",name="Активы",exact=True).click()
            expect(page.get_by_test_id("portfolio-total")).to_have_text(confirmed_assets)
            nav.get_by_role("link",name="Бюджет",exact=True).click()
            expect(balance).to_have_text(confirmed_balance)
        finally:
            page.evaluate("window.resumeDashboardRead()")
        print("Confirmed figures survived budget/assets navigation during a delayed refresh", width)
        # Keep the summary space and viewport while the next month's data is in flight.
        select_budget_month(page, "Ноябрь")
        header = page.locator("header").filter(has=page.get_by_role("heading", name="БЮДЖЕТ И ПОТОКИ"))
        chart = page.get_by_role("region",name="График Cash Flow")
        expect(chart.locator(".recharts-xAxis .recharts-cartesian-axis-tick").last).to_have_text("Ноя 26")
        header_height = header.bounding_box()["height"]
        page.evaluate("""() => {
          const fetchPage = window.fetch.bind(window);
          const wait = new Promise(resolve => window.finishDecember = resolve);
          window.fetch = async (url, options) => {
            if (String(url).includes('budget-fact?month=2026-12')) await wait;
            return fetchPage(url, options);
          };
        }""")
        select_budget_month(page, "Декабрь")
        expect(header).to_contain_text("Декабрь")
        assert abs(header.bounding_box()["height"]-header_height) <= 1
        page.evaluate("window.finishDecember()")


    select_budget_month(page, "Октябрь")
    expect(page.get_by_role("button",name="Месяц Октябрь",exact=True)).to_have_attribute("aria-pressed","true")
    if not LIVE and "month=2026-" in paid.value.url:
        print("Fixture month table",page.locator('table[aria-label="Бюджет по статьям"]').evaluate_all("(ts)=>ts.map(t=>t.innerText.slice(0,320))"))
        october_amount = page.get_by_role("table",name="Бюджет по статьям").get_by_role("link",name="85,75",exact=True)
        october_amount.click()
        expect(page.get_by_label("Дата с")).to_have_value("2026-10-01")
        expect(page.get_by_label("Дата по")).to_have_value("2026-10-31")
        october = page.get_by_role("table", name="Операции по SMS")
        expect(october.locator("tbody tr")).to_have_count(1)
        expect(october.get_by_role("combobox")).to_have_value("medicine")
        nav.get_by_role("link",name="Бюджет",exact=True).click()
    select_budget_month(page, "Ноябрь")
    expect(page.get_by_role("button",name="Месяц Ноябрь",exact=True)).to_have_attribute("aria-pressed","true")
    if LIVE:
        verify_live_portfolio_budget(page, year - (month_number == 1))
    if not LIVE and "month=2026-11" in paid.value.url:
        table = page.get_by_role("table",name="Бюджет по статьям")
        expect(table.locator('th[scope="col"]').filter(has_text="Факт за месяц")).to_contain_text("Ноябрь")
        expect(table.get_by_text("350",exact=True).first).to_be_attached()
        row=table.get_by_role("link",name="350",exact=True).first
        expect(row).to_be_visible()
        row.click()
        expect(page.get_by_role("table",name="Операции по SMS").locator("tbody tr")).to_have_count(1)
        expect(page.get_by_label("Дата с")).to_have_value("2026-11-01")
    if not LIVE:
        page.route("**/downloads/wealth-sms.json", lambda route: route.fulfill(json={"version": "0.2"}))
    nav.get_by_role("link", name="Настройки", exact=True).click()
    app_card = page.get_by_role("region", name="Wealth SMS для Android", exact=True)
    apk = app_card.get_by_role("link", name=re.compile(r"^Скачать APK · версия [0-9.]+$"))
    apk.scroll_into_view_if_needed()
    expect(apk).to_be_in_viewport(ratio=1)
    assert apk.get_attribute("href") == "/downloads/wealth-sms.apk"
    if LIVE:
        manifest = context.request.get(SITE + "/downloads/wealth-sms.json")
        assert manifest.ok
        release = manifest.json()
        expect(apk).to_have_text("Скачать APK · версия " + release["version"])
        with page.expect_download() as download_event:
            apk.click()
        download = download_event.value
        assert download.suggested_filename == "wealth-sms.apk" and download.failure() is None
        path = download.path()
        assert hashlib.sha256(path.read_bytes()).hexdigest() == release["sha256"]
        with zipfile.ZipFile(path) as archive:
            assert {"AndroidManifest.xml", "classes.dex"} <= set(archive.namelist())
        print("Settings APK download verified:", width, "version", release["version"])
    else:
        Path("ui-evidence").mkdir(exist_ok=True)
        app_card.screenshot(path=f"ui-evidence/settings-sms-{width}.png")
    wallets = page.get_by_role("region", name="Подключения кошельков")
    broker = wallets.get_by_role("region", name="Т-Инвестиции", exact=True)
    token_input = broker.get_by_label("Токен только для чтения")
    if linked:
        expect(panel.get_by_text("Телефон привязан", exact=True)).to_be_visible()
    if LIVE:
        expect(token_input.or_(broker.get_by_role("button", name="Отключить импорт"))).to_be_visible()
        if token_input.is_visible():
            assert token_input.get_attribute("type") == "password" and token_input.input_value() == ""
        print("Wallet settings verified:", width, "ready for token" if token_input.is_visible() else "connected")
    else:
        connect_button = broker.get_by_role("button", name="Подключить", exact=True)
        expect(connect_button).to_be_disabled()
        token_input.fill("short")
        connect_button.click()
        expect(broker.get_by_role("alert")).to_contain_text("Проверь формат токена")
        token_input.fill("fixture-read-only-for-ui")
        page.route("**/tinvest/connect", lambda route: route.fulfill(json={"ok": True}))
        page.route("**/tinvest/status", lambda route: route.fulfill(json={"connected":True,"last_sync":None,"error":None}))
        connect_button.click()
        expect(broker.get_by_role("button", name="Отключить импорт")).to_be_visible()
        expect(token_input).to_have_count(0)
        page.unroute("**/tinvest/connect")
        page.unroute("**/tinvest/status")
    nav.get_by_role("link",name="Операции").click()
    expect(page.get_by_role("heading",name="История операций")).to_be_visible()
    with page.expect_response(lambda r: r.request.method == "GET" and r.url == SITE + "/api/v1/director/sms/recent") as refreshed:
        page.get_by_role("button",name="Обновить").click()
    assert refreshed.value.ok, f"SMS history returned HTTP {refreshed.value.status}"
    expect(page.get_by_role("button",name="Обновить")).to_be_enabled()
    assert not page.get_by_role("alert").count()
    if LIVE:
        history = page.get_by_role("table", name="Операции по SMS")
        empty = page.get_by_text("Операций пока нет.", exact=False)
        expect(history.or_(empty)).to_be_visible(timeout=25000)
        print("Owner SMS history:", "has events" if history.is_visible() else "empty")
    else:
        # The first preview also leaves its dated SMS acceptance fixtures in this database.
        expect(page.get_by_role("table",name="Операции по SMS").locator("tbody tr").nth(2)).to_be_visible()
        expect(page.get_by_role("table",name="Операции по SMS").get_by_text(re.compile(r"^ВТБ(?: ·|$)")).first).to_be_visible()
        expect(page.get_by_role("table",name="Операции по SMS").get_by_text(re.compile(r"^Т-Банк(?: ·|$)")).first).to_be_visible()
        Path("ui-evidence").mkdir(exist_ok=True)
        page.screenshot(path=f"ui-evidence/operations-{width}.png")
    filters = page.get_by_role("search",name="Поиск и фильтры")
    expect(filters).to_be_visible()
    if not LIVE:
        filters.get_by_label("Банк",exact=True).select_option("vtb")
        filters.get_by_label("Направление").select_option("out")
        filters.get_by_role("searchbox").fill("350")
        filters.get_by_label("Сортировка").select_option("amount_asc")
        filters.get_by_role("button",name="Применить").click()
        sms_list = page.get_by_role("table", name="Операции по SMS")
        expect(sms_list.locator("tbody tr")).to_have_count(1)
        expect(sms_list).to_contain_text("ВТБ")
    filters.get_by_role("searchbox").fill("qa-no-match-87e16ab0")
    filters.get_by_role("button",name="Применить").click()
    expect(page.get_by_text("По этим условиям операций нет.")).to_be_visible()
    filters.get_by_role("button",name="Сбросить").click()
    print("SMS history filters verified", width)
    category = page.get_by_role("table",name="Операции по SMS").get_by_role("combobox",name="Статья бюджета")
    if not LIVE:
        expense = page.get_by_role("table",name="Операции по SMS").locator("tbody tr").filter(has=page.get_by_text(re.compile(r"^ВТБ(?: ·|$)"))).first.get_by_role("combobox")
        line = "food" if width < 768 else "restaurants"
        with page.expect_response(lambda r: r.request.method == "PUT" and r.url.endswith("/category")) as saved:
            expense.select_option(line)
        assert saved.value.ok
        page.reload()
        expect(expense).to_have_value(line)
    elif history.is_visible():
        expect(category.first).to_be_visible()
        print("Newest SMS category:", "assigned" if category.first.input_value() else "pending")
    nav.get_by_role("link",name="Настройки",exact=True).click()
    page.get_by_role("link",name="Синхронизация",exact=True).click()
    interval = page.get_by_role("spinbutton",name="Интервал в минутах")
    expect(interval).to_be_enabled()
    if not LIVE:
        original = interval.input_value()
        changed = "30" if original != "30" else "45"
        interval.fill(changed)
        page.get_by_role("button",name="Сохранить интервал").click()
        expect(page.get_by_text("Интервал сохранён",exact=True)).to_be_visible()
        page.reload()
        expect(interval).to_have_value(changed)
        interval.fill(original)
        page.get_by_role("button",name="Сохранить интервал").click()
        expect(page.get_by_text("Интервал сохранён",exact=True)).to_be_visible()
    page.get_by_role("link",name="Категории",exact=True).click()
    if LIVE:
        verify_live_sms_sources(page)
    else:
        verify_preview_sms_sources(page, width, device_token)
    page.goto(SITE + "/")
    stamp = page.get_by_test_id("last-synchronization")
    expect(stamp.locator("svg")).to_be_visible()
    expect(stamp.locator(".sr-only")).to_contain_text("Последняя синхронизация")
    summary = page.locator(".wealth-assets-overview [data-metric]")
    expect(summary).to_have_count(6)
    assert summary.evaluate_all("nodes => new Set(nodes.map(n=>Math.round(n.getBoundingClientRect().top))).size === 2")
    sync_state = page.evaluate("""async () => {const r = await fetch("/api/v1/settings/synchronization");
        if (!r.ok) throw Error("Synchronization unavailable"); return r.json();}""")
    if LIVE:
        print("Configured broker interval in minutes",sync_state["interval_minutes"])
    if sync_state["last_success"]:
        expect(stamp.locator("time")).to_have_text(re.compile(r"^\d{2}\.\d{2}\.\d{4},?\s+\d{2}:\d{2}$"))
        expect(stamp.locator("time")).to_have_attribute("datetime",sync_state["last_success"])
    else:
        expect(stamp).to_contain_text("Ожидается первое обновление")
    if LIVE:
        nav.get_by_role("link", name="Настройки", exact=True).click()
        page.get_by_role("link", name="Валюта оценки", exact=True).click()
        expect(page.get_by_label("Валюта портфеля")).to_be_enabled()
        quote = page.request.get(SITE + "/api/v1/director/valuation").json()
        assert quote["date"] and quote["rates"]["USD"] > 0 and quote["rates"]["EUR"] > 0
        expect(page.get_by_label("Валюта портфеля")).to_have_value(quote["currency"])
        print("Available CBR reference rates:", len(quote["rates"]), "effective", quote["date"], "cached fallback", quote["stale"])
        page.get_by_role("link", name="Категории", exact=True).click()
        expect(page.get_by_role("heading",name="Категории",exact=True)).to_be_visible()
        nav.get_by_role("link", name="Операции").click()
    else:
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        nav.get_by_role("link",name="Настройки",exact=True).click()
        page.get_by_role("link",name="Категории",exact=True).click()
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        category_name = f"Поездки QA {width}"
        renamed = f"Такси QA {width}"
        table = page.get_by_role("table",name="Бюджет по статьям")
        viewport = page.get_by_role("region",name="Прокрутка таблицы бюджета")
        expect(table.locator('tr[data-budget-row^="portfolio:in:vtb:"],tr[data-budget-row^="portfolio:out:vtb:"]')).to_have_count(0)
        if width == 1440:
            # Loading the monthly summary above the table can move it between a
            # coordinate hit-test and pointerdown. Target a real, stable month cell.
            expect(page.get_by_role("heading", name="БЮДЖЕТ И ПОТОКИ", exact=True)).to_be_visible()
            viewport.evaluate("el=>{el.scrollTop=0;el.scrollLeft=0}")
            month_cell = table.locator('tr[data-budget-row="budget:balance"] td').nth(4)
            month_cell.hover()
            before = viewport.evaluate("el=>el.scrollLeft")
            rect = month_cell.bounding_box()
            x, y = rect["x"] + rect["width"]/2, rect["y"] + rect["height"]/2
            assert month_cell.evaluate("el=>el.matches(':hover')")
            page.mouse.down()
            page.mouse.move(x-80, y, steps=8)
            page.mouse.up()
            after = viewport.evaluate("el=>el.scrollLeft")
            assert after - before >= 70, f"Budget drag moved {after-before}px for an 80px pointer movement"
            # Constrain the fixture even if this sample budget has very few categories.
            assert viewport.evaluate("""el=>{
                el.style.maxHeight='160px';el.scrollTop=80;
                const top=el.querySelector('thead').getBoundingClientRect().top;
                const pinned=el.scrollTop>0 && Math.abs(top-el.getBoundingClientRect().top)<3;
                el.style.maxHeight='';el.scrollTop=0;el.scrollLeft=0;return pinned;
            }"""), "Budget header should remain visible while scrolling"
        if width == 390:
            verify_sticky_ledger(page, viewport, page.locator(".budget-toolbar"))
            expect(page.get_by_role("button",name="План по месяцам",exact=True)).to_be_in_viewport()
        section = table.locator('[data-budget-row="expenses"]')
        original = section.get_by_title("Двойной клик — переименовать").inner_text()
        section.get_by_text(original,exact=True).dblclick()
        section.get_by_label("Название статьи").fill("Расходы QA")
        section.get_by_label("Название статьи").press("Enter")
        expect(section.get_by_text("Расходы QA",exact=True)).to_be_visible()
        section.get_by_text("Расходы QA",exact=True).dblclick()
        section.get_by_label("Название статьи").press("Escape")
        expect(section.get_by_text("Расходы QA",exact=True)).to_be_visible()
        balance = table.locator('[data-budget-row="budget:balance"]')
        expect(balance.get_by_text("Баланс",exact=True)).to_be_visible()
        toolbar=page.get_by_role("group",name="Управление таблицей бюджета")
        expect(table.get_by_title("Добавить новую категорию")).to_have_count(0)
        header=table.get_by_role("separator",name="Ширина столбца «Статья»")
        if width == 1440:
            header.scroll_into_view_if_needed()
            box=header.bounding_box()
            initial=int(header.get_attribute("aria-valuenow"))
            x,y=box["x"]+box["width"]/2,box["y"]+box["height"]/2
            page.mouse.move(x,y)
            page.mouse.down()
            page.mouse.move(x+40,y,steps=4)
            page.mouse.up()
            expect(header).to_have_attribute("aria-valuenow",str(initial+40))
            assert page.evaluate("JSON.parse(localStorage.getItem('wealth-budget-column-widths'))['Статья']") == initial+40
        assert table.locator('thead th, tr[data-budget-row] td').evaluate_all(
            "cells => cells.every(c => getComputedStyle(c).textAlign === 'center' && getComputedStyle(c).whiteSpace === 'nowrap')")
        settings_tab = context.new_page()
        settings_tab.goto(SITE+"/settings#category-rules")
        choices = settings_tab.locator('#category-rules tr[data-direction="outgoing"] select').first
        expect(choices).to_be_enabled()
        section.locator("td").nth(1).click()
        toolbar.get_by_role("button",name="Добавить новую категорию").click()
        expect(table.locator('[data-budget-row="expenses"] + tr input')).to_be_focused()
        table.get_by_label("Название новой категории").fill(category_name)
        with page.expect_response(lambda r:r.request.method=="POST" and r.url.endswith("/sms/categories")) as created:
            table.get_by_role("button",name="Сохранить категорию").click()
        assert created.value.ok
        line_id = created.value.json()["id"]
        row = table.locator(f'[data-budget-row="{line_id}"]')
        expect(row).to_have_count(1)
        row.locator("td").first.click()
        toolbar.get_by_role("button",name="Добавить подкатегорию").click()
        expect(table.locator(f'[data-budget-row="{line_id}"] + tr input')).to_be_focused()
        table.get_by_label("Название новой категории").fill("Дочерняя " + category_name)
        with page.expect_response(lambda r:r.request.method=="POST" and r.url.endswith("/sms/categories")) as child:
            table.get_by_label("Название новой категории").press("Enter")
        assert child.value.ok
        child_id = child.value.json()["id"]
        watched_parent = choices.locator(f'option[value="{line_id}"]')
        watched_child = choices.locator(f'option[value="{child_id}"]')
        expect(watched_parent).to_have_text(category_name)
        expect(watched_child).to_have_text("Дочерняя " + category_name)
        nav.get_by_role("link",name="Настройки",exact=True).click()
        expect(page.locator("#category-rules select option").filter(has_text="Дочерняя " + category_name).first).to_be_attached()
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        row.get_by_text(category_name,exact=True).dblclick()
        row.get_by_label("Название статьи").fill(renamed)
        with page.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/categories/"+line_id)) as edited:
            row.get_by_label("Название статьи").press("Enter")
        assert edited.value.ok
        expect(watched_parent).to_have_text(renamed)
        nav.get_by_role("link",name="Операции").click()
        op = page.get_by_role("table",name="Операции по SMS").locator("tbody tr").filter(has=page.get_by_text(re.compile(r"^ВТБ(?: ·|$)"))).first.get_by_role("combobox")
        with page.expect_response(lambda r: r.request.method=="PUT" and r.url.endswith("/category")) as moved:
            op.select_option(label=renamed)
        assert moved.value.ok
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        select_budget_month(page, "Ноябрь")
        table = page.get_by_role("table",name="Бюджет по статьям")
        target = table.get_by_role("row").filter(has_text=renamed)
        amount = target.get_by_role("link",name="350",exact=True)
        expect(amount).to_be_visible()
        expect(table.get_by_role("link",name="350",exact=True)).to_have_count(1)
        amount.click()
        expect(page.get_by_role("table",name="Операции по SMS").locator("tbody tr")).to_have_count(1)
        expect(op).to_have_value(line_id)
        event_id = op.locator("xpath=ancestor::tr").get_attribute("data-event-id")
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        row.locator("td").first.click()
        toolbar.get_by_role("button",name="Удалить выбранную категорию").click()
        with page.expect_response(lambda r:r.request.method=="DELETE" and r.url.endswith("/categories/"+line_id)) as removed:
            table.get_by_role("button",name="Удалить",exact=True).click()
        assert removed.value.ok
        expect(row).to_have_count(0)
        expect(table.locator(f'[data-budget-row="{child_id}"]')).to_have_count(0)
        expect(watched_parent).to_have_count(0)
        expect(watched_child).to_have_count(0)
        expect(choices).to_be_enabled()
        settings_tab.close()
        nav.get_by_role("link",name="Операции").click()
        op = page.locator(f'tr[data-event-id="{event_id}"] select')
        expect(op).to_have_value("exp-unmapped")
        with page.expect_response(lambda r: r.request.method=="PUT" and r.url.endswith("/category")) as restored:
            op.select_option("food")
        assert restored.value.ok
        print("Created and renamed category, reassigned 350 RUB, verified monthly fact and drilldown", width)
    page.get_by_role("link",name="Т-Инвестиции",exact=True).click()
    expect(page.get_by_role("heading",name="Т-Инвестиции",exact=True)).to_be_visible()
    expect(page.get_by_label("Токен только для чтения").or_(page.get_by_role("button",name="Отключить импорт"))).to_be_visible()
    if not LIVE:
        movements = page.get_by_role("list",name="Движения по счетам")
        expect(movements.get_by_role("listitem")).to_have_count(50)
        page.get_by_role("button",name="Далее",exact=True).click()
        expect(movements.get_by_role("listitem")).to_have_count(1)
        expect(movements).to_contain_text("QAOLD")
        filters.get_by_label("Счёт",exact=True).select_option("qa-account")
        filters.get_by_label("Тип операции").select_option("OPERATION_TYPE_DIVIDEND")
        filters.get_by_label("Валюта").select_option("rub")
        filters.get_by_role("searchbox").fill("qaold")
        filters.get_by_label("Сортировка").select_option("amount_desc")
        filters.get_by_role("button",name="Применить").click()
        expect(page.get_by_role("button",name="Назад",exact=True)).to_have_count(0)
        expect(movements).to_contain_text("QAOLD")
    filters.get_by_role("searchbox").fill("qa-no-match-87e16ab0")
    filters.get_by_role("button",name="Применить").click()
    expect(page.get_by_text("По этим условиям движений нет.")).to_be_visible()
    filters.get_by_role("button",name="Сбросить").click()
    print("Investment history filters verified", width)
    if not LIVE:
        page.screenshot(path=f"ui-evidence/tinvest-{width}.png")
    page.get_by_role("main").last.get_by_role("link",name="История операций").click()
    page.get_by_role("link",name="Подключение телефона и загрузка Wealth SMS").click()
    if linked:
        expect(page.get_by_text("Телефон привязан", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Подключить другой телефон")).to_be_visible()
        expect(page.get_by_role("button", name="Привязать телефон", exact=True)).to_have_count(0)
    expect(page.get_by_role("button",name="Предварительные операции")).to_be_visible()
    page.get_by_role("button",name="Предварительные операции").click()
    expect(page.get_by_role("status")).not_to_be_empty()
    if not LIVE:
        page.once("dialog",lambda dialog: dialog.accept())
        page.get_by_role("button",name="Отозвать доступ телефонов").click()
        expect(page.get_by_text("Телефон ещё не привязан", exact=True)).to_be_visible()
        page.get_by_role("link", name="Wealth", exact=True).click()
        nav.get_by_role("link",name="Настройки",exact=True).click()
        expect(pair).to_be_visible()

        page.route("**/api/v1/director/sms/status", lambda route: route.fulfill(status=503))
        page.reload(wait_until="domcontentloaded")
        expect(panel.get_by_role("button",name="Повторить проверку")).to_be_visible()
        expect(pair).to_have_count(0)
        page.unroute("**/api/v1/director/sms/status")
        panel.get_by_role("button",name="Повторить проверку").click()
        expect(pair).to_be_visible()
        session = context.storage_state()
        with context.browser.new_context(storage_state=session,ignore_https_errors=True) as reopened:
            tab = reopened.new_page()
            tab.goto(SITE+"/transactions",wait_until="domcontentloaded")
            expect(tab.get_by_role("heading",name="История операций")).to_be_visible()
    if not LIVE and width == 1440:
        # Run after the normal preview scenarios. These amounts exist only in its disposable DB.
        for metric, value in (("план","1234,56"),("факт","789,12")):
            payload = {"text":f"План-факт бюджет food 2026-11 {metric} {value}","event_id":str(uuid4())}
            endpoint = "http://127.0.0.1:8081/api/v1/director/message"
            headers = {"Authorization":"Bearer "+os.environ["WEALTH_BOT_KEY"]}
            saved = httpx.post(endpoint, json=payload, headers=headers)
            saved.raise_for_status()
            repeat = httpx.post(endpoint, json=payload, headers=headers)
            repeat.raise_for_status()
            assert "Уже принято" in repeat.json()["reply"]
        page.reload(wait_until="domcontentloaded")
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        select_budget_month(page, "Ноябрь")
        table = page.get_by_role("table",name="Бюджет по статьям")
        target = table.locator('[data-budget-row="food"]')
        confirmation = page.locator("details").filter(has=page.get_by_text("Ручная сверка · Ноябрь",exact=True))
        confirmation.locator("summary").click()
        expect(confirmation).to_contain_text("789,12")
        assert "789,12" not in target.locator("td").nth(1).inner_text()
        page.get_by_role("button",name="План по месяцам",exact=True).click()
        expect(target).to_contain_text(re.compile(r"1\s?234,56"))
        expect(target.get_by_role("spinbutton")).to_have_count(0)
        page.get_by_role("button",name="Факт по операциям",exact=True).click()
        print("Director budget monthly plan, fact and retry verified")
    if not LIVE:
        # This scenario writes only to the disposable pre-deployment database.
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        plan_mode = page.get_by_role("button",name="План по месяцам",exact=True)
        fact_mode = page.get_by_role("button",name="Факт по операциям",exact=True)
        select_budget_month(page, "Февраль")
        table = page.get_by_role("table",name="Бюджет по статьям")
        cell = table.locator('tr[data-budget-row="food"] td').nth(2)
        original_fact = cell.inner_text()
        plan_mode.click()
        cell.get_by_role("button").click()
        editor = cell.get_by_role("textbox")
        with page.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/budget-plan")) as autosave:
            editor.fill("1678,39")
        assert autosave.value.ok
        month = autosave.value.json()["month"]
        def confirmed_plan():
            items = page.evaluate("""async () => {
                const response = await fetch('/api/v1/director/period-values', {cache:'no-store'});
                if (!response.ok) throw Error('Cannot read the confirmed budget plan');
                return (await response.json()).items;
            }""")
            return next(item for item in items if item["scope"]=="budget"
                        and item["metric"]=="plan" and item["target"]=="food" and item["month"]==month)
        assert confirmed_plan()["amount"] == 1678.39
        with page.expect_response(lambda r:r.url.endswith("/period-values")):
            page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(editor).to_have_value("1678,39")
        editor.fill("2689,47")
        with page.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/budget-plan")) as leaving:
            nav.get_by_role("link",name="Активы",exact=True).click()
        assert leaving.value.ok and confirmed_plan()["amount"] == 2689.47
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        plan_mode.click()
        expect(cell.get_by_role("button")).to_have_text(re.compile(r"2\s?689,47"))
        page.reload(wait_until="domcontentloaded")
        plan_mode.click()
        expect(cell.get_by_role("button")).to_have_text(re.compile(r"2\s?689,47"))
        cell.get_by_role("button").click()
        with page.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/budget-plan")) as cleared:
            editor.fill("")
            editor.press("Enter")
        assert cleared.value.ok and confirmed_plan()["cleared"]
        expect(cell.get_by_role("button")).to_have_text("—")
        fact_mode.click()
        expect(cell).to_have_text(original_fact)
        print("Plan autosave, tab switch, reload, explicit clear and read-only actual verified",width)
    print(("Live" if LIVE else "Preview"),width,"dashboard, SMS history and pairing controls passed")


with sync_playwright() as playwright:
    args = [] if LIVE else ["--host-resolver-rules=MAP wealth.nighttech.ru 127.0.0.1:9443","--no-proxy-server"]
    browser = playwright.chromium.launch(args=args)
    for width,height in ((390,844),(1440,900)):
        with browser.new_context(viewport={"width":width,"height":height},is_mobile=width<768,
                                 has_touch=width<768, ignore_https_errors=not LIVE) as ctx:
            verify(ctx,width)
    browser.close()
