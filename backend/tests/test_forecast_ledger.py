from datetime import date
from decimal import Decimal
from app.forecast.model import Terms, annuity, project, shift

START = date(2026,11,25)
EVENT = date(2031,7,1)
BASE = {"assets":[{"value":"2500000"}], "plans":{"2026-11":{"income":{"Работа":"500000"}, "expense":{"Дом":"150000"}}}}


def mortgage(rate, years=20):
    return Terms(name="Ипотека",kind="mortgage",event=EVENT,amount=20000000,down=2000000,
                 annual_rate=rate,years=years)


def test_operation_month_and_full_horizon():
    t = mortgage(20)
    assert annuity(t) == Decimal("339764.92")
    end = shift(EVENT,120)
    rows = project(START,end,BASE,t)
    base = project(START,end,BASE)
    assert rows[0]["flow"] == 70000 and rows[-1]["date"] == "2041-07-01"
    july = next(i for i,r in enumerate(rows) if r["date"]=="2031-07-31")
    assert rows[:july] == base[:july]
    origin = rows[july]
    assert (origin["capital"],origin["property"],origin["debt"],origin["down"]) == (base[july]["capital"],22000000,20000000,2000000)
    first = rows[july+1]
    assert first["interest"] == Decimal("333333.33") and first["payment"] == annuity(t)
    assert base[july+1]["capital"]-first["capital"] == first["interest"]
    assert len(rows) == 177 and rows[-1]["debt"] > 0


def test_zero_rate_payoff_and_missing_inputs():
    t = mortgage(0,1)
    rows = project(START,shift(EVENT,120),BASE,t)
    closed=next(r for r in rows if r["date"]=="2032-07-31")
    assert closed["debt"] == 0 and sum(r["principal"] for r in rows)==20000000
    assert all(r["interest"]==0 for r in rows)
    unknown=project(START,shift(EVENT,120),{**BASE,"plans":{}},t)
    assert unknown[-1]["capital"] is None and unknown[-1]["debt"]==0
    assert shift(date(2028,2,29),120)==date(2038,2,28)


def test_regular_flow_prorated_and_future_plans():
    t=Terms(name="Доход", kind="income", event=date(2026,12,16),amount=31000)
    source={**BASE,"plans":{**BASE["plans"],"2026-12":{"income":{"Работа":"510000"}}}}
    rows=project(START,date(2026,12,31),source,t)
    assert rows[-1]["income"]==526000 and rows[-1]["expense"]==150000


def test_delayed_purchase_keeps_income_on_unspent_portfolio_and_debits_only_selected():
    start, end = date(2030,1,1), date(2031,1,31)
    snapshot = {"assets":[{"portfolio_id":"savings","value":"100000"},{"portfolio_id":"card","value":"50000"}],
                "plans":{"2030-01":{"income":{},"expense":{}}}}
    def buy(day):
        return Terms(name="Покупка",kind="purchase",event=day,amount=80000,funding_id="savings")
    rates = {"savings":Decimal(12)}
    early = project(start,end,snapshot,buy(start),rates=rates)
    late = project(start,end,snapshot,buy(date(2031,1,1)),rates=rates)
    base = project(start,end,snapshot,rates=rates)
    assert late[:-1] == base[:-1]
    assert abs(late[-2]["portfolios"]["savings"] - 112000) < Decimal(".10")
    assert early[-1]["property"] == late[-1]["property"] == 80000
    assert early[-1]["portfolios"]["card"] == late[-1]["portfolios"]["card"] == 50000
    assert 9600 < late[-1]["capital"] - early[-1]["capital"] < 9800


def test_funded_purchase_shortfall_on_event_before_budget_and_loan_proceeds():
    start = date(2030,1,1)
    source = {"assets":[{"portfolio_id":"cash","value":"1000"}],
              "plans":{"2030-01":{"income":{"net":300},"expense":{}}}}
    purchase = Terms(name="Станок",kind="financed_purchase",event=start,amount=1200,annual_rate=0,
                     years=1,down=1100,funding_id="cash")
    rows = project(start,date(2031,1,31),source,purchase,budget_id="cash")
    assert rows[0]["portfolios"]["cash"] == 200 and rows[0]["first_shortfall"] == "2030-01-01"
    assert rows[0]["shortfall"] == 100 and rows[0]["capital"] == 1300
    assert rows[1]["payment"] == 100 and rows[-1]["debt"] == 0
    def loan(rate):
        t = Terms(name="Кредит",kind="loan",event=start,amount=1200,annual_rate=rate,years=1,funding_id="cash")
        return project(start,date(2031,1,31),source,t)
    free, paid = loan(0), loan(12)
    assert paid[0]["draw"] == 1200 and paid[0]["portfolios"]["cash"] == 2200
    assert paid[0]["property"] == 0 and paid[0]["capital"] == 1300
    assert paid[-1]["debt"] == free[-1]["debt"] == 0
    assert free[-1]["capital"]-paid[-1]["capital"] == paid[-1]["total_interest"] > 0


def test_general_asset_loss_partial_month_and_average_future_budget():
    start = date(2031,1,1)
    s = {"assets":[{"portfolio_id":"a","value":"10000"}],"plans":{
        "2031-01":{"income":{"work":1000},"expense":{}}, "2031-02":{"income":{"work":3000},"expense":{}}}}
    buy = Terms(name="Авто",kind="purchase",event=date(2031,1,31),amount=9000,asset_rate=-20,funding_id="a")
    rows = project(start,date(2031,3,31),s,buy,rates={"a":Decimal(12)})
    assert 8990 < rows[0]["property"] < 9000 and rows[0]["portfolios"]["a"] > 1080
    assert rows[-1]["property"] < rows[0]["property"] and rows[-1]["income"] == 2000
