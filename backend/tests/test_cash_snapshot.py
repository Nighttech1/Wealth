from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

from app.director.cash_snapshot import project, snapshot, unavailable
from app.director.free_rubles import build_cash

NOW = datetime(2026,12,12,12,tzinfo=timezone.utc)
STAMP = NOW.isoformat()


def observation():
    cash = build_cash({"money":[{"currency":"rub","units":"8000"}]}, {},
                      {"money":[{"currency":"rub","units":"6500"}]}, "ACCOUNT_TYPE_TINKOFF")
    return snapshot(cash, None, "revision", STAMP, STAMP)


def test_reserved_is_applied_once_and_only_to_new_plan():
    rows = [{"reserve_id":uuid4(),"amount":Decimal("1000"),"broker_order_id":None},
            {"reserve_id":uuid4(),"amount":Decimal("2000"),"broker_order_id":"linked"}]
    data = observation()
    view = project(data, "Подушка", rows, 10000, {"minutes":60,"as_of":NOW})
    assert view["plan_reserved_kopecks"] == 100000 and view["for_new_plan_kopecks"] == 700000
    assert view["withdraw"]["kopecks"] == 650000 and view["buy"]["kopecks"] == 800000
    assert view == project(data, "Подушка", rows, 10000, {"minutes":60,"as_of":NOW})
    assert view["state_revision"] != project(data, "Подушка", [], 10000, {"minutes":60,"as_of":NOW})["state_revision"]


def test_stale_and_repeated_failure_keep_previous_only_as_evidence():
    data = observation()
    expired = project(data, "Подушка", [], 0, {"minutes":15,"as_of":NOW+timedelta(minutes=20)})
    assert expired["buy"]["status"] == "stale"
    assert expired["for_new_plan_kopecks"] is None
    assert expired["withdraw"]["last_success"]["kopecks"] == 650000
    for rev in ("fail1","fail2"):
        data = snapshot(unavailable("error","Сбой"), data, rev, None, STAMP)
        assert data["buy"]["last_success"] == {"kopecks":800000, "observed_at":STAMP}
        assert data["buy"]["kopecks"] is None


def test_cash_snapshot_postgres(db_user_id):
    from app.db import db_connection
    from app.director import balance_snapshot, tinvest, trade_plan
    from psycopg.types.json import Jsonb
    owner = db_user_id
    current = datetime.now(timezone.utc)
    month = (current+timedelta(hours=3)).strftime("%Y-%m")
    data = observation()
    data["observed_at"] = current.isoformat()
    with db_connection() as conn:
        conn.execute("""INSERT INTO tinvest_accounts(user_id,account_id,name,total,currency,cash_availability)
            VALUES(%s,'example','Подушка',100000,'rub',%s)""",(owner,Jsonb(data)))
        conn.execute("INSERT INTO wealth_sync_schedule(user_id) VALUES(%s)",(owner,))
    def read():
        def version():
            with db_connection() as conn:
                return balance_snapshot.revision(conn,owner)
        return balance_snapshot.read_snapshot(owner,version,lambda:tinvest.balances(owner=owner,with_revision=True))
    import json
    def cash(result):
        return json.loads(result.raw)["items"][0]["cash_availability"]
    before = read()
    assert cash(before)["for_new_plan_kopecks"] == 800000
    event = uuid4()
    for _ in range(2):
        trade_plan.command(owner,event,month+" покупка 1000 SBER @счёт Подушка")
    after = read()
    assert after.etag != before.etag and cash(after)["for_new_plan_kopecks"] == 700000
    trade_plan.command(owner,uuid4(),month+" покупка 1000 SBER @счёт Подушка @заявка QA-1")
    assert cash(read())["for_new_plan_kopecks"] == 800000
    with db_connection() as conn:
        conn.execute("UPDATE wealth_sync_schedule SET interval_minutes=15 WHERE user_id=%s",(owner,))
        conn.execute("DELETE FROM wealth_monthly_trade_plan WHERE user_id=%s",(owner,))
        conn.execute("DELETE FROM director_value_receipts WHERE user_id=%s",(owner,))
    assert read().etag != before.etag
