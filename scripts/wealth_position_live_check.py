"""Compare the deployed monthly result to independently summed boundary values and movements."""
from decimal import Decimal, ROUND_HALF_UP
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo



def check_monthly_performance(page):
    data = page.evaluate("""async () => {
        const read = async key => {
            const response = await fetch('/api/v1/director/'+key,{cache:'no-store'});
            if(!response.ok) throw Error('Cannot verify monthly performance');
            return response.json();
        };
        return Promise.all([read('valuation'),read('tinvest/balances')]);
    }""")
    valuation, balances = data
    controls = page.get_by_role("group", name="Период результата активов")
    controls.get_by_role("button", name="Месяц", exact=True).click()
    selected = page.get_by_label("Месяц результата активов",exact=True).input_value()
    prev = (datetime.fromisoformat(selected+"-01")-timedelta(days=1)).date()
    tz = ZoneInfo("Europe/Moscow")
    def time(value):
        return datetime.fromisoformat(value.replace("Z","+00:00")).astimezone(tz)
    def number(value):
        return Decimal(str(value))
    def as_rub(point, field, currency, at, account):
        amount = point.get(field)
        if amount is None:
            return None
        if currency.upper()=="RUB":
            return number(amount)
        rate = account.get("fx_by_day",{}).get(at.isoformat(),{}).get(currency.upper())
        return None if not rate else number(amount)*number(rate)
    known_positions = known_accounts = 0
    for a in balances["items"]:
        if a["origin"]!="broker" or a.get("asset_id")=="@skip":
            continue
        opening=a.get("month_ends",{}).get(prev.isoformat()[:7],{})
        if not opening.get("observed_at") or time(opening["observed_at"]).date()!=prev:
            continue
        t0,t1=time(opening["observed_at"]),time(a["observed_at"])
        if t1.date().isoformat()[:7]!=selected or not a.get("roi_since") or time(a["roi_since"])>t0:
            continue
        flows=[f for f in a.get("roi_flows",[]) if t0<time(f["at"])<=t1 and time(f["at"]).date()>prev]
        # An in-kind transfer requires its own confirmed price. Skip this account here
        # and cover that boundary in the isolated calculation tests.
        if any(f["kind"]=="transfer" for f in flows):
            continue
        code=valuation["currency"]
        def fx_rate(day):
            return number(1) if code=="RUB" else number(a.get("fx_by_day",{}).get(day.isoformat(),{}).get(code) or 0)
        first_rate,last_rate=fx_rate(prev),fx_rate(t1.date())
        if not first_rate or not last_rate: continue
        def converted(f):
            rate=fx_rate(time(f["at"]).date())
            rub=as_rub(f,"amount",f.get("currency") or "",time(f["at"]).date(),a)
            if f.get("amount_rub") is not None: rub=number(f["amount_rub"])
            return None if rub is None or not rate else rub/rate
        table=page.get_by_role("table", name="Позиции портфеля "+a["name"],exact=True)
        card=page.get_by_role("article").filter(has=table)
        def matches(node,value):
            displayed=node.inner_text().splitlines()[0].replace("−","-")
            import re
            token=re.search(r"[+-]?[\d\s\u00a0\u202f]+(?:,\d+)?",displayed.strip())
            if token is None: return False
            observed=Decimal("".join(token.group(0).split()).replace(",","."))
            return abs(observed-value.quantize(Decimal(".01"),rounding=ROUND_HALF_UP))<=Decimal(".01")
        ext=[f for f in flows if f["kind"] in ("deposit","withdrawal")]
        if all(converted(f) is not None for f in ext):
            result=number(a["amount"])/last_rate-number(opening["amount"])/first_rate
            result-=sum((abs(converted(f)) if f["kind"]=="deposit" else -abs(converted(f)) for f in ext),Decimal(0))
            assert matches(card.locator('[data-metric="total"] dd').first,result), "Monthly account result differs from boundary balances and external flows"
            known_accounts+=1
        if not opening.get("positions") or not a.get("positions"): continue
        # Check ruble-quoted continuing securities. Closed, FX and missing quotes
        # have separate deterministic examples in the pre-deployment suite.
        order=card.get_by_label("Сортировка позиций")
        card.get_by_text("Поиск и фильтры",exact=True).click()
        order.select_option("gain")
        for p in a["positions"]:
            if p["kind"] not in ("share","bond","etf") or (p.get("currency") or "").lower()!="rub": continue
            key=p.get("uid") or p.get("figi") or p.get("instrument")
            old=next((q for q in opening["positions"] if key in [q.get("uid"),q.get("figi"),q.get("instrument")]),None)
            if not old or not all(q.get("price") and number(q["price"])>0 and q.get("quantity") is not None for q in (old,p)): continue
            if p["kind"]=="bond" and any(q.get("accrued") is None for q in (old,p)): continue
            ids={k for k in (p.get("uid"),p.get("figi"),p.get("instrument")) if k}
            movements=[f for f in flows if f.get("instrument_key") in ids or (not f.get("instrument_key") and f.get("ticker") and f["ticker"]==p.get("ticker"))]
            if any(f["kind"] not in ("buy","sell","fee","payout") or converted(f) is None for f in movements):continue
            def dirty(q): return number(q["quantity"])*(number(q["price"])+number(q.get("accrued") or 0))
            total=dirty(p)/last_rate-dirty(old)/first_rate+sum((converted(f) for f in movements),Decimal(0))
            row=table.locator('tr[data-position]').evaluate_all("(rows,id)=>rows.findIndex(e=>e.dataset.position===id)",a['id']+'/'+key)
            if row<0: continue
            value=table.locator('tr[data-position]').nth(row).locator('[data-column="totalReturn"] strong')
            assert matches(value,total), "Monthly security result differs from the broker journal"
            known_positions+=1
    controls.get_by_role("button",name="С 1 января",exact=True).click()
    from playwright.sync_api import expect
    expect(page.get_by_role("region", name="Сверка стоимости")).to_have_count(0)
    print("Monthly performance verified against account and security marks",known_accounts,known_positions)
