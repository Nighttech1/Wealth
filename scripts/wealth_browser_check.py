"""Browser release check. Only synthetic preview data may appear in screenshots."""
import hashlib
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
        account["positions"] = [
            {"instrument": "QA-B", "name":"Тестовая облигация", "gainPercent":"-5", "priceGain":"-1500", "ticker":"BOND-QA-B", "kind": "bond", "quantity": "3", "price": "10000", "currency": "rub"},
            {"instrument": "QA-A", "name":"Тестовая акция", "gainPercent":"25", "priceGain":"1250", "ticker":"SHARE-QA-A", "kind": "share", "quantity": "5", "price": "1250", "averagePrice": "1000", "currency": "rub",
             "annualPayouts": {"asOf": "2026-11-27", "amounts": {"rub": "100"}}},
        ]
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
        for section in (overview_header, account_header):
            switch = section.get_by_role("button",name=re.compile("^Полная доходность"))
            block = section.locator("dl > div").filter(has=tab.get_by_role("button",name=re.compile("^Полная доходность")))
            expect(block.locator("dd").first).to_have_text(re.compile(r"^199\s153,81\s%$"))
            coverage = block.locator("small")
            expect(coverage).to_have_text(re.compile(r"^Учтено позиций 13 из \d+$"))
            assert int(coverage.inner_text().split()[-1]) > 13
            switch.click()
            expect(switch).to_have_attribute("aria-pressed","false")
            expect(block.locator("dd").first).to_have_text(re.compile(r"^12\s347\s536\s*₽$"))
            switch.click()
        expect(account_header.get_by_text("Учтено позиций 13 из 14",exact=True)).to_be_visible()
        headers = holdings.locator('thead th[data-column]')
        keys = headers.evaluate_all("nodes=>nodes.map(th=>th.dataset.column)")
        assert keys[:2] == ["name","totalReturn"]
        assert len(keys) == len(set(keys)) and "gainPercent" not in keys and "forecastYield" not in keys
        if width == 1440:
            assert keys[-3:] == ["priceGain","forecast","income"], "Legacy layout should retain the user's column order"
        unknown = holdings.locator("tr[data-position]").filter(has_text="QA-B")
        expect(unknown.locator('[data-column="totalReturn"] summary')).to_have_text("—")
        expect(tab.get_by_role("img", name="Распределение портфеля На машину",exact=True)).to_be_visible()
        expect(holdings).to_contain_text("QA-A")
        expect(holdings).to_contain_text("QA-B")
        assert holdings.evaluate("t=>{const scroller=t.parentElement; scroller.scrollLeft=120; return scroller.scrollLeft>0}")

        stock = holdings.locator("tr[data-position]").filter(has_text="QA-A")
        expect(stock.locator('[data-column="quantity"]')).to_have_text("5")
        expect(stock.locator('[data-column="forecast"]')).to_have_text("500")
        subtotal = holdings.locator("tr.wealth-subtotal").filter(has_text="Акции")
        expect(stock.locator('[data-column="totalReturn"] summary')).to_have_text("37,14")
        expect(subtotal.locator('[data-column="totalReturn"] summary')).to_have_text(re.compile(r"^199\s153,81$"))
        set_column_mode(holdings, "totalReturn", "amount")
        expect(stock.locator('[data-column="totalReturn"] summary')).to_have_text(re.compile(r"^1\s857$"))
        expect(subtotal.locator('[data-column="totalReturn"] summary')).to_have_text(re.compile(r"^12\s347\s535,91$"))
        breakdown = stock.locator('[data-column="totalReturn"]')
        breakdown.locator("summary").click()
        expect(breakdown.get_by_text("Прирост открытой позиции",exact=True)).to_be_visible()
        expect(breakdown.locator("dd")).to_have_text([re.compile(r"1\s250 RUB"), "107 RUB", "500 RUB", re.compile(r"5\s000 RUB")])
        breakdown.locator("summary").click()
        for key, expected in [("income", "2,14"), ("forecast", "10"), ("priceGain","25"),
                              ("averagePrice","100"), ("price","125"), ("valueRub","16,69")]:
            set_column_mode(holdings, key, "percent")
            field = stock.locator(f'[data-column="{key}"]')
            expect(field.locator("summary") if field.locator("summary").count() else field).to_have_text(expected)
            if key != "forecast":  # Persist one percentage selection across navigation and currency changes.
                set_column_mode(holdings, key, "amount")
        expect(stock.locator('[data-column="income"] summary')).to_have_text("107")
        wide_value = holdings.locator('tr[data-position] [data-column="income"] summary').filter(has_text=re.compile(r"^12\s345\s678,91$"))
        expect(wide_value).to_have_text(re.compile(r"^12\s345\s678,91$"))
        assert wide_value.evaluate("""cell => {
            const text = document.createRange();
            text.selectNodeContents(cell);
            const bounds = text.getBoundingClientRect(), box = cell.closest("td").getBoundingClientRect();
            return text.getClientRects().length === 1 && bounds.left >= box.left - 1 && bounds.right <= box.right + 1;
        }"""), "Full eight-digit amount must fit on one line, including its fractional part"
        expect(subtotal.locator('[data-column="valueRub"]')).to_have_text(re.compile(r"^7\s*450$"))
        expect(subtotal.locator('[data-column="income"] summary')).to_have_text(re.compile(r"^12\s345\s785,91$"))
        scroller=holdings.locator("..")
        scroller.evaluate("el=>{el.scrollIntoView({block:'center'});el.scrollLeft=0;el.scrollTop=0}")
        box=scroller.bounding_box()
        x,y=box["x"]+box["width"]*.72,box["y"]+box["height"]*.72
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
        destination = holdings.get_by_role("button", name="Стоимость", exact=True)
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
        account = dynamics.get_by_role("row").filter(has_text="На машину")
        account.get_by_role("button").click()
        group = dynamics.get_by_role("row").filter(has_text="Облигации")
        group.get_by_role("button").click()
        expect(dynamics.get_by_text("Тестовая облигация · QA-B",exact=True)).to_be_visible()

        # Exercise currency selection, persistence after navigation and conversion on both viewports.
        tab.goto(SITE+"/settings#valuation")
        with tab.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/valuation/USD")) as saved_fx:
            tab.get_by_label("Валюта портфеля").select_option("USD")
        assert saved_fx.value.ok
        tab.goto(SITE)
        holdings=tab.get_by_role("table",name="Позиции портфеля На машину",exact=True)
        holdings.get_by_role("button",name=re.compile("Акции")).click()
        stock=holdings.locator("tr[data-position]").filter(has_text="QA-A")
        expect(stock.locator('[data-column="income"] summary')).to_have_text("1,07")
        assert holdings.locator('thead th').evaluate_all("nodes=>nodes.map(th=>th.dataset.column)") == persisted_order
        expect(holdings.locator('th[data-column="forecast"]')).to_have_attribute("data-mode","percent")
        expect(stock.locator('[data-column="forecast"]')).to_have_text("10")
        set_column_mode(holdings,"forecast","amount")
        expect(stock.locator('[data-column="forecast"]')).to_have_text("5")
        expect(stock.locator('[data-column="totalReturn"] summary')).to_have_text("11,07")
        set_column_mode(holdings,"totalReturn","percent")
        expect(stock.locator('[data-column="totalReturn"] summary')).to_have_text("22,14")
        stock.locator('[data-column="income"] summary').click()
        expect(stock.locator('[data-column="income"]')).to_contain_text("Налог · -0,13")
        expect(stock.locator('[data-column="price"]')).to_have_text("11")
        tab.goto(SITE+"/settings#valuation")
        expect(tab.get_by_label("Валюта портфеля")).to_have_value("USD")
        with tab.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/valuation/RUB")) as reset:
            tab.get_by_label("Валюта портфеля").select_option("RUB")
        assert reset.value.ok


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
            const gain = p.price!=null && basis>0 ? convert(units*(Number(p.price)-Number(p.averagePrice)),p.currency)
                : p.priceGain!=null ? convert(Number(p.priceGain),p.currency) : NaN;
            const receipts = (account.payouts??[]).filter(r=>r.month<=month);
            const attributed = receipts.filter(r=>r.instrument_key ? [p.uid,p.figi].includes(r.instrument_key) :
                r.ticker && r.ticker===p.ticker && account.positions.filter(x=>x.ticker===p.ticker).length===1);
            const covered = attributed.length || account.income_since && !receipts.some(r=>!r.instrument_key && !r.ticker);
            const income = covered && attributed.every(r=>r.amount!=null && r.currency)
                ? attributed.reduce((sum,r)=>sum+convert(Number(r.amount),r.currency),0) : NaN;
            return {id:account.id+'/'+(p.uid||p.figi),account:account.name,kind:p.kind,forecast,basis,total:gain+income+forecast};
        }).filter(p=>Number.isFinite(p.forecast));
        const sample = examples.find(p=>p.forecast>0 && Number.isFinite(p.total) && p.basis>0)
            ?? examples.find(p=>Number.isFinite(p.total) && p.basis>0) ?? examples[0];
        if (!sample) throw Error('No position with a convertible payout calendar');
        const fmt = n => Number.isFinite(n) ? number.format(n) : '—';
        return {counts, id:sample.id, account:sample.account, kind:sample.kind,
            forecast: [fmt(sample.forecast),fmt(100*sample.forecast/sample.basis)],
            totalReturn: [fmt(sample.total),fmt(100*sample.total/sample.basis)]};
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
    for key in ("forecast","totalReturn"):
        for index,mode in enumerate(("amount","percent")):
            set_column_mode(table,key,mode)
            matches = table.locator("tr[data-position]").evaluate_all("""(rows,s)=>{
                const row = rows.find(r=>r.dataset.position===s.id);
                const cell = row?.querySelector('[data-column="'+s.key+'"]');
                return !!cell && (cell.querySelector('summary')??cell).textContent===s.expected;
            }""", {"id":ready["id"],"key":key,"expected":ready[key][index]})
            assert matches, f"Live {key} in {mode} mode must agree with verified broker inputs"
    print("Live annual payouts and total return agree in both display modes")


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
                const label = el.closest('dd').parentElement.querySelector('dt')?.textContent ?? '';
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
        page.route("**/*", lambda route: route.continue_() if route.request.method in {"GET","HEAD","OPTIONS"}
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
        # The filter must remain usable when the initial balance response arrives late.
        page.evaluate("""() => {
          const request = window.fetch.bind(window);
          const gate = new Promise(resolve => { window.releaseBalances = resolve; });
          window.fetch = async (input, init) => {
            if (String(input).endsWith('/tinvest/balances')) await gate;
            return request(input, init);
          };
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
        expect(bank.get_by_role("status")).to_have_text("Загрузка счетов…")
        search.fill("машину")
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
            assert page.get_by_test_id("portfolio-total").inner_text().strip() == reconciliation["expected"]
            print("Live assets agree with the included account balances")
        verify_live_calendar(page)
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
    toolbar = dynamics.get_by_role("group", name="Поиск и фильтры динамики")
    expect(toolbar.get_by_role("searchbox")).to_be_visible()
    expect(toolbar.get_by_label("Фильтр по стоимости")).to_be_visible()
    expect(toolbar.get_by_label("Сортировка по активам")).to_be_visible()
    expect(dynamics.get_by_text(re.compile("^Стоимость активов ·"))).to_have_count(0)
    table = dynamics.get_by_role("table", name="Динамика по периодам")
    toolbar.get_by_role("searchbox").fill("qa-no-match-87e16ab0")
    expect(table.locator("tbody tr")).to_have_count(0)
    toolbar.get_by_role("searchbox").fill("")
    expect(table.locator("tbody tr").first).to_be_visible()
    legend = dynamics.get_by_role("list", name="Состав распределения")
    expect(legend).to_be_attached()
    assert legend.evaluate("node => node.scrollHeight <= node.clientHeight + 1")
    periods = dynamics.locator("button[data-column-id]")
    expect(periods.first).to_have_css("text-align", "center")
    periods.first.click()
    expect(periods.first).to_have_attribute("aria-pressed","true")
    dynamics.get_by_role("button",name="Скрыть рентабельность").click()
    expect(dynamics.get_by_role("button",name="Показать рентабельность")).to_be_visible()
    if not LIVE:
        dynamics.screenshot(path=f"ui-evidence/dynamics-{width}.png")
        verify_asset_tables(page, width)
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
        workspace.get_by_role("button",name="Сохранить сценарий").click()
        expect(workspace.get_by_role("button", name=f"Покупка QA {width}",exact=True)).to_have_attribute("aria-pressed","true")
        workspace.get_by_role("button",name="Сравнить сценарии",exact=True).click()
        expect(workspace.get_by_role("table",name="Активы",exact=True)).to_contain_text(terms["name"])
        expect(workspace.get_by_role("table",name="Месячный бюджет",exact=True)).to_contain_text(f"Покупка QA {width}")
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
    expect(fact).to_be_visible()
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
    print("Monthly SMS history and displayed budget categories reconciled", width)

    select_budget_month(page, "Октябрь")
    expect(fact.get_by_role("heading")).to_contain_text("Октябрь")
    if not LIVE and "month=2026-" in paid.value.url:
        print("Selected fixture month", fact.get_by_role("heading").inner_text(), "budget tables", page.locator('table[aria-label="Бюджет по статьям"]').count())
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
    expect(fact.get_by_role("heading")).to_contain_text("Ноябрь")
    if not LIVE and "month=2026-11" in paid.value.url:
        table = page.get_by_role("table",name="Бюджет по статьям")
        expect(table.locator('th[scope="col"]').filter(has_text="Факт по банкам")).to_contain_text("Ноябрь")
        expect(table.get_by_text("350",exact=True).first).to_be_attached()
        row=fact.locator("a[href*='direction=out']").first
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
        expect(page.get_by_role("table",name="Операции по SMS").locator("tbody tr")).to_have_count(3)
        expect(page.get_by_role("table",name="Операции по SMS").get_by_text("ВТБ",exact=True).first).to_be_visible()
        expect(page.get_by_role("table",name="Операции по SMS").get_by_text("Т-Банк",exact=True)).to_be_visible()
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
        expense = page.get_by_role("table",name="Операции по SMS").locator("tbody tr").filter(has=page.get_by_text("ВТБ", exact=True)).first.get_by_role("combobox")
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
    mapping_table = page.get_by_role("table",name="Сопоставление категорий")
    expect(mapping_table.get_by_role("columnheader")).to_have_count(2)
    expect(mapping_table.get_by_role("columnheader",name="Категория из SMS")).to_be_visible()
    expect(mapping_table.get_by_role("columnheader",name="Категория в Wealth")).to_be_visible()
    if not LIVE:
        editor = page.get_by_role("region",name="Категории операций и бюджета")
        title = f"Категория из настроек QA {width}"
        editor.get_by_label("Название категории").fill(title)
        editor.get_by_role("button",name="Добавить категорию").click()
        expect(editor.get_by_text("Сохранено",exact=True)).to_be_visible()
        expect(mapping_table.locator("select").first.locator("option",has_text=title)).to_have_count(1)
        block = page.locator("#category-rules")
        block.get_by_role("button",name="Добавить правило").click()
        block.get_by_label("Новая категория из SMS").fill(f"Новая QA {width}")
        block.get_by_label("Категория Wealth для нового правила").select_option(label=title)
        block.get_by_role("button",name="Сохранить",exact=True).click()
        expect(mapping_table.get_by_role("rowheader",name=f"Новая QA {width}")).to_be_visible()
    print("Sync interval and two-column SMS mapping verified", width)
    page.goto(SITE + "/")
    stamp = page.get_by_test_id("last-synchronization")
    expect(stamp).to_contain_text("Последняя синхронизация")
    sync_state = page.evaluate("""async () => {const r = await fetch("/api/v1/settings/synchronization");
        if (!r.ok) throw Error("Synchronization unavailable"); return r.json();}""")
    if sync_state["last_success"]:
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
        rules=page.locator("#category-rules")
        rule=rules.get_by_label("Статья для SMS · Покупки QA",exact=True)
        save=rules.get_by_role("button",name="Сохранить",exact=True)
        line="food" if width<768 else "restaurants"
        rule.select_option(line)
        expect(save).to_be_enabled()
        save.click()
        expect(rules.get_by_text("Правила сохранены",exact=True)).to_be_visible()
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        nav.get_by_role("link",name="Настройки",exact=True).click()
        page.get_by_role("link",name="Категории",exact=True).click()
        expect(rule).to_have_value(line)
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        category_name = f"Поездки QA {width}"
        renamed = f"Такси QA {width}"
        table = page.get_by_role("table",name="Бюджет по статьям")
        table.locator('[data-budget-row="expenses"]').get_by_title("Добавить подстроку").click()
        page.get_by_label("Название новой статьи").fill(category_name)
        with page.expect_response(lambda r:r.request.method=="POST" and r.url.endswith("/sms/categories")) as created:
            page.get_by_role("button",name="Создать статью").click()
        assert created.value.ok
        line_id = created.value.json()["id"]
        row = table.locator(f'[data-budget-row="{line_id}"]')
        expect(row).to_have_count(1)
        row.get_by_text(category_name,exact=True).dblclick()
        row.get_by_label("Название статьи").fill(renamed)
        with page.expect_response(lambda r:r.request.method=="PUT" and r.url.endswith("/categories/"+line_id)) as edited:
            row.get_by_label("Название статьи").press("Enter")
        assert edited.value.ok
        nav.get_by_role("link",name="Операции").click()
        op = page.get_by_role("table",name="Операции по SMS").locator("tbody tr").filter(has=page.get_by_text("ВТБ",exact=True)).first.get_by_role("combobox")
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
        expect(target).to_contain_text(re.compile(r"1\s?234,56"))
        expect(target).to_contain_text("789,12")
        expect(target.get_by_role("spinbutton")).to_have_count(0)
        expect(page.get_by_text("Факт · сверено директором",exact=False).first).to_be_visible()
        print("Director budget monthly plan, fact and retry verified")
    print(("Live" if LIVE else "Preview"),width,"dashboard, SMS history and pairing controls passed")


with sync_playwright() as playwright:
    args = [] if LIVE else ["--host-resolver-rules=MAP wealth.nighttech.ru 127.0.0.1:9443","--no-proxy-server"]
    browser = playwright.chromium.launch(args=args)
    for width,height in ((390,844),(1440,900)):
        with browser.new_context(viewport={"width":width,"height":height},is_mobile=width<768,
                                 has_touch=width<768, ignore_https_errors=not LIVE) as ctx:
            verify(ctx,width)
    browser.close()
