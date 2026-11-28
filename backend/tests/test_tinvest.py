"""Run against the isolated release database, using deterministic broker pages."""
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
