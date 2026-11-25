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
