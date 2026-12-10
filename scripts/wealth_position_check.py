"""Exercise the position result using an isolated broker account with dated trades."""
import re
from urllib.parse import urlsplit

from playwright.sync_api import expect


def verify_position_results(page, width):
    url = urlsplit(page.url)
    site = f"{url.scheme}://{url.netloc}"
    title = "Сверка результата QA"

    def security(key, price, units=1):
        return dict(instrument=key, uid=key, name="Бумага "+key, ticker=key, kind="share",
                    price=str(price), quantity=str(units), averagePrice="100", currency="rub")

    def cash(units):
        return dict(instrument="RUB", kind="available_cash", currency="rub", price="1", quantity=str(units))

    opening = [security("LOSS",100000), security("GAIN",100), security("SOLD",100,10)]
    current = [security("LOSS",95000), security("GAIN",150), cash(3020)]
    current[0]["annualPayouts"] = {"asOf":"2026-12-01","amounts":{"rub":"5000"}}
    def flow(stamp, key, kind, amount):
        return dict(at=stamp+"T10:00:00+03:00",instrument_key=key,ticker=key,kind=kind,amount=str(amount),
                    currency="rub",operation_type="OPERATION_TYPE_"+("DIVIDEND" if kind=="payout" else "SELL"))
    account = dict(id="broker:period-qa", name=title, asset_id=None, origin="broker", amount=98170,
                   account_type="ACCOUNT_TYPE_TINKOFF", observed_at="2026-12-01T12:00:00+03:00",
                   roi_complete=True, roi_since="2024-01-01", positions=current, income_since="2024-01-01",
                   month_ends={
                        "2025-12":dict(amount=101100,positions=opening,observed_at="2025-12-31T21:00:00+03:00"),
                        "2026-11":dict(amount=98170,positions=[security("LOSS",97000),security("GAIN",150),cash(1020)],
                                       observed_at="2026-11-30T21:00:00+03:00")},
                   payouts=[dict(month="2026-12",day="2026-12-01",kind="OPERATION_TYPE_DIVIDEND",ticker="LOSS",
                                 instrument_key="LOSS",currency="rub",amount=2000)],
                   roi_flows=[flow("2026-11-16","SOLD","sell",480),flow("2026-11-18","SOLD","sell",540),
                              flow("2026-12-01","LOSS","payout",2000)],
                   fx_by_day={d:{"USD":100} for d in ["2025-12-31","2026-11-30","2026-12-01","2026-11-16","2026-11-18"]},
                   budget_cash={"2026-12":{"income":2000,"expense":0}})
    quote = dict(currency="RUB",rates={"RUB":1,"USD":100},date="2026-12-01",stale=False)
    ctx = page.context
    with ctx.browser.new_context(storage_state={"cookies":ctx.cookies(),"origins":[]},viewport={"width":width,"height":844},
                                 has_touch=width<768,is_mobile=width<768,ignore_https_errors=True) as isolated:
        tab = isolated.new_page()
        tab.clock.set_fixed_time("2026-12-01T15:00:00+03:00")
        tab.route("**/api/v1/director/tinvest/balances", lambda r:r.fulfill(json={"items":[account],"confirmed_categories":[]}))
        tab.route("**/api/v1/director/valuation",lambda r:r.fulfill(json=quote))
        tab.route("**/api/v1/director/valuation/*",lambda r:r.fulfill(json={}))
        tab.route("**/api/v1/sync/state",lambda r:r.fulfill(json={"keys":{},"updated_at":None}))
        tab.goto(site)
        controls=tab.get_by_role("group",name="Период результата активов")
        controls.get_by_role("button",name="С 1 января",exact=True).click()
        card = tab.get_by_role("article").filter(has=tab.get_by_role("heading",name=title))
        pnl = card.locator('[data-metric="total"] dd').first
        expect(pnl).to_have_text(re.compile(r"[-−]2\s930\s*₽"))
        card.get_by_role("button",name=re.compile("^В минусе 1$")).click()
        table=card.get_by_role("table")
        result=table.locator('tr[data-position$="/LOSS"] [data-column="totalReturn"]')
        expect(result).to_contain_text(re.compile(r"[-−]3\s000\s*₽"))
        assert result.evaluate("el=>el.getBoundingClientRect().right<=el.closest('[role=region]').getBoundingClientRect().right+1"), "Profit must fit next to the position name"
        result.get_by_role("button").click()
        dialog=tab.get_by_role("dialog")
        expect(dialog).to_contain_text(re.compile(r"[-−]5\s000\s*₽"))
        expect(dialog).to_contain_text(re.compile(r"2\s000\s*₽"))
        expect(dialog).to_contain_text(re.compile(r"[-−]3\s*%"))
        tab.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(card.locator(".wealth-selection-total")).to_contain_text(re.compile(r"[-−]3\s000"))
        current[0].pop("annualPayouts")
        with tab.expect_response(lambda r:r.url.endswith("/tinvest/balances")):
            tab.evaluate("window.dispatchEvent(new Event('wealth-synchronization'))")
        expect(result).to_contain_text(re.compile(r"[-−]3\s000\s*₽"))
        expect(pnl).to_have_text(re.compile(r"[-−]2\s930\s*₽"))
        card.get_by_text("Поиск и фильтры",exact=True).click()
        card.get_by_role("button",name=re.compile("^Все ")).click()
        card.get_by_label("Сортировка позиций").select_option("loss")
        expect(table.locator("tr[data-position]").first).to_have_attribute("data-position",re.compile(r"/LOSS$"))
        sold=table.locator('tr[data-position$="/SOLD"]')
        expect(sold).to_contain_text("Закрыта")
        expect(sold.locator('[data-column="totalReturn"]')).to_contain_text(re.compile(r"\+20\s*₽"))
        controls.get_by_role("button",name="Месяц",exact=True).click()
        expect(result).to_contain_text("Без изменений")
        controls.get_by_role("button",name="С 1 января",exact=True).click()
        expect(result).to_contain_text(re.compile(r"[-−]3\s000\s*₽"))
        quote["currency"]="USD"
        with tab.expect_response(lambda r:r.url.endswith("/valuation")):
            tab.evaluate("window.dispatchEvent(new Event('wealth-synchronization'))")
        expect(result).to_contain_text(re.compile(r"[-−]30\s*\$"))
        quote["currency"]="RUB"
        nav=tab.get_by_role("navigation",name="Мобильная навигация" if width<768 else "Основные разделы")
        nav.get_by_role("link",name="Бюджет",exact=True).click()
        # The market loss is excluded; only the one settled dividend affects this reference line.
        incoming=tab.locator('tr[data-budget-row="portfolio:in:broker:period-qa"]')
        outgoing=tab.locator('tr[data-budget-row="portfolio:out:broker:period-qa"]')
        expect(incoming.locator("td").nth(1)).to_have_text(re.compile(r"2\s000"))
        expect(outgoing.locator("td").nth(1)).to_have_text("0")
        print("Signed position, closed sales, account, budget, currency and period reconciled",width)
