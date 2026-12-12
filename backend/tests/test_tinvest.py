"""Run against the isolated release database, using deterministic broker pages."""
from contextlib import nullcontext
from datetime import date, datetime, timedelta, timezone
import json
import os
from uuid import uuid4

import httpx
import pytest
from app.db import db_connection
from app.director import tinvest as bank
from app.director import tinvest_worker as worker
from app.director import sms


pytestmark = pytest.mark.skipif(os.getenv("WEALTH_QA_DATABASE") != "fixture", reason="requires isolated release database")


def test_sync_replays_and_recovers(monkeypatch):
    token = "test-readonly-" + str(uuid4())
    monkeypatch.setenv("JWT_SECRET", "fixture-only-for-the-investment-tests")
    now = datetime.now(timezone.utc)
    sample = (now - timedelta(days=1)).isoformat()
    version = 1
    def upstream(req):
        body = json.loads(req.content)
        if req.url.path.endswith("/GetAccounts"):
            res = {"accounts":[{"id":"test","accessLevel":bank.READ_ONLY,"name":"ИИС"}]}
        elif req.url.path.endswith("/GetPortfolio"):
            res = {"totalAmountPortfolio":{"currency":"rub","units":"760","nano":550000000}}
        elif req.url.path.endswith("/GetWithdrawLimits"):
            res = {"money":[{"currency":"rub","units":"650"}]}
        elif req.url.path.endswith("/GetPositions"):
            res = {"money": [{"currency": "rub", "units": "760", "nano": 550000000}]}
        else:
            assert req.url.path.endswith("/GetOperationsByCursor")
            if not datetime.fromisoformat(body["from"]) <= datetime.fromisoformat(sample) <= datetime.fromisoformat(body["to"]):
                res = {}
            elif body.get("cursor") == "page2":
                if version == 2:
                    return httpx.Response(503)
                res = {"items":[{"id":"buy","date":sample,"name":"Покупка","type":"OPERATION_TYPE_BUY",
                                  "payment":{"currency":"usd","units":"-5","nano":-125000000}}]}
            else:
                res = {"items":[{"id":"transfer" + str(version),"date":sample,"name":"Пополнение",
                                  "type":"OPERATION_TYPE_INPUT","payment":{"currency":"rub","units":"130"}}],
                       "hasNext":True,"nextCursor":"page2"}
        return httpx.Response(200,json=res)
    monkeypatch.setattr(bank, "client", lambda _: httpx.Client(transport=httpx.MockTransport(upstream)))
    monkeypatch.setattr(worker, "client", bank.client)
    monkeypatch.setattr(worker, "get_rates", lambda owner, refresh: {"stale": False})
    monkeypatch.setattr(bank.HistoricalRates, "__call__", lambda self, day: {"RUB":1, "USD":100})
    bank.connect_broker(bank.Credentials(token=token))
    assert worker.run_due()
    from app.routers.settings_router import synchronization, set_synchronization, SyncInterval
    initial = synchronization()
    assert initial["interval_minutes"] == 60 and initial["last_success"]
    assert set_synchronization(SyncInterval(minutes=30))["interval_minutes"] == 30
    view = bank.overview(0)
    assert not view["error"] and len(view["items"]) == 2
    assert str(view["accounts"][0]["total"]).startswith("760.55")
    assert {i["currency"] for i in view["items"]} == {"rub","usd"}
    assert float(next(i["amount"] for i in view["items"] if i["operation_id"] == "buy")) == -5.125
    assert [m["operation_id"] for m in bank.overview(0, account="test", currency="USD", q="покуп", direction="out", kind="OPERATION_TYPE_BUY")["items"]] == ["buy"]
    assert not bank.overview(0, currency="rub", q="Покупка")["items"]
    for version in (2, 3, 3):
        with db_connection() as conn:
            conn.execute("UPDATE tinvest_connections SET next_sync=now()")
        assert worker.run_due()
        view = bank.overview(0)
        ids = {i["operation_id"] for i in view["items"]}
        assert ids == {"buy", "transfer1" if version == 2 else "transfer3"}
        assert bool(view["error"]) == (version == 2)
        cash = next(i for i in bank.balances()["items"] if i["id"]=="broker:test")["cash_availability"]
        if version == 2:
            assert cash["buy"]["status"] == "error" and cash["buy"]["kopecks"] is None
            assert cash["buy"]["last_success"]["kopecks"] == 76055
        else:
            assert cash["buy"]["kopecks"] == 76055
        if version == 2:
            assert synchronization()["last_success"] == initial["last_success"]
        else:
            assert synchronization()["last_success"] > initial["last_success"]
    set_synchronization(SyncInterval(minutes=60))
    bank.disconnect()
    assert not bank.overview(0)["connected"]
    # Remove only this test's synthetic records before the preview browser runs.
    with db_connection() as conn:
        conn.execute("DELETE FROM tinvest_accounts WHERE account_id='test'")


def test_sms_enrichment_preserves_manual_choice():
    from fastapi import HTTPException
    owner = sms.get_or_create_default_user_id()
    event = uuid4()
    token = str(uuid4())
    body = sms.Event(event_id=event, bank="vtb", received_at=datetime(2026,11,24,8,tzinfo=timezone.utc), kopecks=-35000,
                     card_suffix="1234",balance_kopecks=710025)
    with db_connection() as conn:
        conn.execute("INSERT INTO sms_devices(user_id,token_hash,expires_at) VALUES(%s,%s,now())", (owner,sms.digest(token)))
    try:
        for category in (None, "food", "food"):
            sms.receive(body.model_copy(update={"category":category}), "Bearer "+token)
        facts=sms.budget_fact("2026-11")["items"]
        assert [(r["category"],r["count"],r["kopecks"]) for r in facts]==[("food",1,35000)]
        sources=bank.balances()["items"]
        assert any(s["id"]=="vtb:1234" and s["amount"]==7100.25 for s in sources)
        item = next(i for i in sms.recent()["items"] if i["id"] == event)
        assert item["line_id"] == "food"
        sms.choose_category(event, sms.CategoryChoice(line_id="restaurants"))
        sms.receive(body.model_copy(update={"category":"food"}), "Bearer "+token)
        assert next(i for i in sms.recent()["items"] if i["id"] == event)["line_id"] == "restaurants"
        assert sms.budget_fact("2026-11")["items"][0]["category"]=="restaurants"
        with pytest.raises(HTTPException):
            sms.choose_category(event, sms.CategoryChoice(line_id="income-other"))
        sms.choose_category(event,sms.CategoryChoice(line_id="own-transfer"))
        assert not sms.budget_fact("2026-11")["items"]
    finally:
        with db_connection() as conn:
            conn.execute("DELETE FROM sms_events WHERE event_id=%s", (event,))
            conn.execute("DELETE FROM sms_devices WHERE token_hash=%s", (sms.digest(token),))


def test_sms_filters_precede_pagination_and_use_moscow_dates():
    owner = sms.get_or_create_default_user_id()
    ids = [uuid4() for _ in range(52)]
    start = datetime(2026, 4, 30, 20, 59, tzinfo=timezone.utc)
    try:
        with db_connection() as conn:
            with conn.cursor() as cur:
                cur.executemany("""INSERT INTO sms_events(user_id,event_id,bank,received_at,kopecks,budget_line_id)
                        VALUES (%s,%s,'vtb',%s,%s,'food')""", [
                    (owner, eid, start + timedelta(minutes=i), -100*(52-i)) for i,eid in enumerate(ids)])
        first = sms.recent(bank="vtb")
        assert first["has_more"] and len(first["items"]) == 50
        assert [x["id"] for x in sms.recent(bank="vtb", offset=50)["items"]] == [ids[1], ids[0]]
        assert sms.recent(q="52,00", category="food", bank="vtb", direction="out")["items"][0]["id"] == ids[0]
        assert not sms.recent(q="52,00", since=date(2026,5,1))["items"]
        assert sms.recent(until=date(2026,4,30), sort="oldest")["items"][0]["id"] == ids[0]
        assert sms.recent(sort="amount_desc")["items"][0]["id"] == ids[-1]
        assert sms.recent(sort="amount_asc")["items"][0]["id"] == ids[0]
    finally:
        with db_connection() as conn:
            conn.execute("DELETE FROM sms_events WHERE user_id=%s AND event_id=ANY(%s)", (owner, ids))

def test_cash_and_securities_use_different_sources():
    def upstream(request):
        key = json.loads(request.content)["id"]
        return httpx.Response(200, json={"instrument": {
            "name": "Тестовый выпуск" if key == "bond" else "Юань",
            "ticker": "BOND123456" if key == "bond" else "CNYRUB",
            "nominal": {"currency": "cny"},
        }})
    def holding(uid, kind, quantity, price, currency):
        return {"instrumentUid": uid, "instrumentType": kind, "quantity": {"units": quantity},
                "currentPrice": {"currency": currency, "units": price}}
    portfolio = {"positions": [holding("bond","bond",2,5,"cny"), holding("cny","currency",10,12,"rub")]}
    limits = {"money": [{"currency":"cny","units":10}],"blocked":[{"currency":"cny","units":3}]}
    with httpx.Client(transport=httpx.MockTransport(upstream)) as api:
        bond, cash = bank.read_holdings(api, portfolio, limits, {})
    assert (bond["name"], bond["ticker"], bond["kind"], bond["valueRub"]) == ("Тестовый выпуск","BOND123456","bond","120")
    assert (cash["kind"], cash["instrument"], cash["quantity"], cash["price"]) == ("available_cash","CNY","7","12")


def test_currency_acquisition_cost_survives_backfill_and_sync_replay(monkeypatch):
    owner = bank.get_or_create_default_user_id()
    aid = "fx-qa-" + str(uuid4())
    uid = str(uuid4())
    now = datetime.now(timezone.utc)
    opened = now - timedelta(days=550)
    entries = []
    for offset, units, amount in [(520, 100, -8000), (20, 50, -5000), (1, -30, 3300)]:
        entries.append({"date": (now - timedelta(days=offset)).isoformat(), "id": str(offset),
                        "type": "OPERATION_TYPE_BUY" if units > 0 else "OPERATION_TYPE_SELL",
                        "instrumentType":"currency", "instrumentUid":uid, "quantityDone":str(abs(units)),
                        "payment":{"currency":"rub","units":str(amount)}})

    def upstream(api, method, params):
        if method.endswith("/GetAccounts"):
            return {"accounts":[{"id":aid,"accessLevel":bank.READ_ONLY,"openedDate":opened.isoformat()}]}
        if method.endswith("/GetPortfolio"):
            return {"totalAmountPortfolio":{"units":"12000","currency":"rub"}, "positions":[]}
        if method.endswith("/GetWithdrawLimits"):
            return {"money":[]}
        if method.endswith("/GetPositions"):
            return {"money":[{"currency":"usd","units":"120"}]}
        if method.endswith("/CurrencyBy"):
            return {"instrument":{"nominal":{"currency":"usd"}}}
        assert method.endswith("/GetOperationsByCursor")
        rows = [e for e in entries if params["from"] <= e["date"] <= params["to"]]
        return {"items":[e for e in rows if e["type"] in params.get("operationTypes", [e["type"]])]}

    monkeypatch.setattr(bank, "call", upstream)
    class Rates:
        request_budget = 0
        def __call__(self, day):
            return {"RUB":1}

    monkeypatch.setattr(bank, "HistoricalRates", lambda conn: Rates())
    # Roll back this account and active flags; another test may share the fixture DB.
    with db_connection() as conn:
        monkeypatch.setattr(bank, "db_connection", lambda: nullcontext(conn))
        try:
            for i in range(3):
                bank.sync(conn, owner, None, now if i else None)
                positions, complete = conn.execute(
                    "SELECT positions,cash_history_complete FROM tinvest_accounts WHERE user_id=%s AND account_id=%s",
                    (owner, aid)).fetchone()
                assert complete == (i > 0)
                source = next(s for s in bank.balances()["items"] if s["id"] == "broker:" + aid)
                assert source["positions"] == positions
                assert source["month_starts"] and source["month_ends"]
                if complete:
                    assert [float(f["fx_quantity"]) for f in source["roi_flows"]] == [100, 50, -30]
                    assert [float(f["amount_rub"]) for f in source["roi_flows"]] == [-8000, -5000, 3300]
                    assert float(positions[0]["cashUnitCosts"]["RUB"]) == pytest.approx(13000 / 150)
                    count = conn.execute("SELECT count(*) FROM tinvest_movements WHERE user_id=%s AND account_id=%s",
                                         (owner, aid)).fetchone()[0]
                    assert count == 3
                else:
                    assert "cashUnitCosts" not in positions[0]
        finally:
            conn.rollback()


def test_budget_cash_uses_settled_income_and_deductions_by_moscow_month(monkeypatch):
    owner = bank.get_or_create_default_user_id()
    aid = "cash-qa-" + str(uuid4())
    # The foreign receipt is credited in the next Moscow month.
    entries = [
        ("2019-10-31 20:00+00", "COUPON", 1000, "rub"),
        ("2019-10-31 20:00+00", "DIVIDEND_TAX", -130, "rub"),
        ("2019-10-31 20:00+00", "SERVICE_FEE", -15, "rub"),
        ("2019-10-31 20:00+00", "TAX_CORRECTION", 6, "rub"),
        ("2019-10-31 20:00+00", "TAX_CORRECTION", -3, "rub"),
        ("2019-10-31 20:00+00", "INPUT", 20000, "rub"),
        ("2019-10-31 20:00+00", "BUY", -10000, "rub"),
        ("2019-10-31 20:00+00", "BOND_REPAYMENT_FULL", 10000, "rub"),
        ("2019-10-31 21:01+00", "DIVIDEND", 2, "usd"),
        ("2019-10-31 21:01+00", "BROKER_FEE", -1, "zzz"),
    ]
    with db_connection() as conn:
        monkeypatch.setattr(bank, "db_connection", lambda: nullcontext(conn))
        try:
            conn.execute("""INSERT INTO tinvest_accounts(user_id,account_id,name,total,currency)
                            VALUES(%s,%s,'QA',500,'rub')""", (owner, aid))
            conn.execute("""INSERT INTO wealth_historical_fx(requested_day,effective_day,rates)
                            VALUES('2019-11-01','2019-11-01','{"USD":70.22}')
                            ON CONFLICT(requested_day) DO UPDATE SET rates=excluded.rates""")
            for i, (at, kind, amount, currency) in enumerate(entries):
                conn.execute("""INSERT INTO tinvest_movements(user_id,account_id,operation_id,occurred_at,
                            operation_type,name,ticker,amount,currency) VALUES (%s,%s,%s,%s,%s,'QA','',%s,%s)""",
                             (owner, aid, str(i), at, "OPERATION_TYPE_"+kind, amount, currency))
            view = next(row for row in bank.balances()["items"] if row["id"] == "broker:" + aid)
            cash = view["budget_cash"]
            assert cash["2019-10"] == {"income":1006, "expense":148, "deposit":20000}
            assert float(cash["2019-11"]["income"]) == 140.44
            assert cash["2019-11"]["expense"] is None
        finally:
            conn.rollback()


def test_first_priced_instrument_observations_survive_total_only_daily_snapshots(monkeypatch):
    owner = bank.get_or_create_default_user_id()
    aid = "roi-qa-" + str(uuid4())
    stock = {"uid": "qa-stock", "kind": "share", "quantity": "2", "currency": "rub"}
    bond = {"figi": "qa-bond", "kind": "bond", "quantity": "1", "currency": "rub"}
    with db_connection() as conn:
        monkeypatch.setattr(bank, "db_connection", lambda: nullcontext(conn))
        try:
            conn.execute("""INSERT INTO tinvest_accounts(user_id,account_id,name,total,currency)
                         VALUES(%s,%s,'QA',500,'rub')""", (owner, aid))
            for day, positions in [(1, []), (2, [dict(stock, price="0")]),
                                   (3, [dict(stock, price="90")]),
                                   (4, [dict(stock, price="100"), dict(bond, valueRub="110")])]:
                at = datetime(2026, 11, day, 13, tzinfo=timezone.utc)
                conn.execute("""INSERT INTO wealth_broker_daily(user_id,account_id,day,amount,currency,observed_at,positions)
                             VALUES(%s,%s,%s,500,'rub',%s,%s::jsonb)""", (owner,aid,at.date(),at,json.dumps(positions)))
            view = next(row for row in bank.balances()["items"] if row["id"] == "broker:" + aid)
            assert view["month_starts"]["2026-11"]["positions"] == []
            starts = view["position_starts"]["2026-11"]
            assert {(s["uid"] or s["figi"], s["observed_at"].day) for s in starts} == {("qa-stock",3), ("qa-bond",4)}
            assert len(starts) == 2
        finally:
            conn.rollback()


def test_maturity_cashflows_require_complete_fixed_schedule(monkeypatch):
    nominal = {"units":"1000", "currency":"rub"}
    info = {"maturityDate":"2027-11-27", "nominal":nominal, "initialNominal":nominal}
    def coupon(number, start, end):
        return {"couponNumber":number, "couponStartDate":start, "couponDate":end,
                "couponType":"COUPON_TYPE_FIX", "payOneBond":{"units":"25", "currency":"rub"}}
    coupons = [coupon(1,"2026-11-27","2027-05-27"), coupon(2,"2027-05-27","2027-11-27")]
    def broker(api, method, params):
        return {"instrument":info} if method.endswith("/BondBy") else {"events":coupons}
    monkeypatch.setattr(bank, "call", broker)
    def project():
        return bank.bond_projection(None, {"uid":"qa"}, date(2026,11,27))["terms"]
    assert [p["amount"] for p in project()["payments"]] == ["25","25","1000"]
    info["floatingCouponFlag"] = True
    assert project() is None
    info.pop("floatingCouponFlag")
    coupons[0]["fixDate"] = "2026-11-27"
    assert [p["amount"] for p in project()["payments"]] == ["25","1000"]
    coupons[1]["couponNumber"] = 3
    assert project() is None
    coupons.pop()
    assert project() is None


def test_execution_metadata_and_exchange_calendar():
    from app.director.broker_evidence import attach_quote_dates, execution_details
    sample = {"type":"OPERATION_TYPE_INPUT_SECURITIES", "instrumentUid":"s1", "instrumentType":"share",
              "quantityDone":"0", "quantity":"4", "price":{"units":"12", "nano":500000000, "currency":"usd"}}
    evidence = execution_details(sample, {"s1":{"name":"Бумага А"}}, bank.money)
    assert evidence == {"instrument_kind":"share", "instrument_name":"Бумага А", "quantity":"4",
                        "transfer_value":"50.0", "transfer_currency":"usd"}
    assert "transfer_value" not in execution_details({**sample,"price":{}}, {}, bank.money)
    assert "transfer_value" not in execution_details({**sample,"instrumentType":"bond"}, {}, bank.money)
    assert execution_details({"type":"OPERATION_TYPE_SELL","quantity":"10","quantityRest":"4"}, {}, bank.money)["quantity"] == "6"

    trade = {**sample, "type":"OPERATION_TYPE_BUY", "quantityDone":"4"}
    assert "execution_price" not in execution_details(trade, {}, bank.money)
    trade["tradesInfo"] = {"trades":[{"quantity":"4", "price":{"units":12,"nano":500000000}}]}
    assert execution_details(trade, {}, bank.money)["execution_price"] == "12.5"
    trade["tradesInfo"]["trades"].append({"quantity":"1","price":{"units":13}})
    assert "execution_price" not in execution_details(trade, {}, bank.money)

    quote_time = "2026-12-04T15:32:00Z"
    snapshot = datetime.fromisoformat("2026-12-06T13:00:00Z")  # Sunday.
    def upstream(method, params):
        if method.endswith("/GetLastPrices"):
            return {"lastPrices":[{"instrumentUid":x, "time":quote_time,"price":{"units":100}} for x in params["instrumentId"]]}
        return {"exchanges":[{"exchange":"EXCHANGE","days":[{"isTradingDay":True,
            "startTime":"2026-12-04T07:00:00Z","endTime":"2026-12-04T16:00:00Z"}]}]}
    matched = {"kind":"share","uid":"s1","price":"100","exchange":"EXCHANGE","currency":"rub"}
    older = {**matched,"uid":"s2","price":"90"}
    bond = {**matched,"uid":"b","kind":"bond","price":"502", "bondProjection":{"nominal":"502","currency":"rub"}}
    attach_quote_dates([matched,older,bond], snapshot, {}, {}, upstream, bank.money)
    assert matched["quoteStatus"] == bond["quoteStatus"] == "current"
    assert "quoteAt" not in older


def test_period_journal_keeps_closed_positions_and_fx_boundaries(monkeypatch,db_user_id):
    from psycopg.types.json import Jsonb
    aid = "closed-qa"
    start = datetime.fromisoformat("2025-12-31T16:00:00Z")
    end = datetime.fromisoformat("2026-01-31T16:00:00Z")
    sold = datetime.fromisoformat("2025-12-31T21:05:00Z")  # Already January 1 in Moscow.
    security = {"uid":"qa1","ticker":"QA","kind":"share","quantity":"10","price":"100","currency":"rub"}
    with db_connection() as conn:
        monkeypatch.setattr(bank, "db_connection", lambda: nullcontext(conn))
        try:
            conn.execute("""INSERT INTO tinvest_accounts(user_id,account_id,name,total,currency,synced_at,
                positions,cash_history_complete,cash_history_before) VALUES (%s,%s,'QA',1020,'rub',%s,'[]',true,%s)""",
                (db_user_id,aid,end,start))
            for stamp, positions, total, rate in ((start,[security],1000,90),(end,[],1020,92)):
                conn.execute("""INSERT INTO wealth_broker_daily(user_id,account_id,day,observed_at,positions,amount,currency)
                    VALUES (%s,%s,%s,%s,%s,%s,'rub')""", (db_user_id,aid,stamp.date(),stamp,Jsonb(positions),total))
                conn.execute("""INSERT INTO wealth_historical_fx VALUES (%s,%s,%s) ON CONFLICT(requested_day)
                    DO UPDATE SET rates=EXCLUDED.rates""", (stamp.date(),stamp.date(),Jsonb({"RUB":1,"USD":rate})))
            conn.execute("""INSERT INTO wealth_historical_fx VALUES ('2026-01-01','2025-12-31','{"RUB":1,"USD":91}')
                ON CONFLICT(requested_day) DO UPDATE SET rates=EXCLUDED.rates""")
            conn.execute("""INSERT INTO tinvest_movements(user_id,account_id,operation_id,occurred_at,operation_type,
                name,ticker,amount,currency,instrument_key,execution) VALUES (%s,%s,'sale',%s,'OPERATION_TYPE_SELL',
                'Продажа','QA',12,'usd','qa1','{"instrument_kind":"share","quantity":"10"}')""", (db_user_id,aid,sold))
            conn.execute("""INSERT INTO tinvest_movements(user_id,account_id,operation_id,occurred_at,operation_type,
                name,ticker,amount,currency,execution) VALUES (%s,%s,'fee',%s,'OPERATION_TYPE_BROKER_FEE',
                'Комиссия','',-3,'rub','{"parent_operation_id":"sale"}')""", (db_user_id,aid,sold))
            source = next(row for row in bank.balances(owner=db_user_id)["items"] if row["id"] == "broker:"+aid)
            assert source["month_ends"]["2025-12"]["positions"] == [security] and source["month_ends"]["2026-01"]["positions"] == []
            fee, flow = source["roi_flows"]
            assert fee["instrument_key"] == "qa1" and fee["ticker"] == "QA" and fee["amount_rub"] == -3
            assert flow["operation_id"] == "sale" and flow["quantity"] == "10" and flow["instrument_kind"] == "share"
            assert flow["amount_rub"] == 1092 and flow["operation_type"] == "OPERATION_TYPE_SELL"
            assert source["fx_by_day"]["2026-01-31"]["USD"] == 92
            assert source["last_operation_at"] == sold
        finally:
            conn.rollback()
