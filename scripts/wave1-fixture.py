"""Seed and verify the isolated release database before browser checks."""
import json
from pathlib import Path
from uuid import uuid4

from app.db import db_connection
from app.user_context import get_or_create_default_user_id


def main():
    owner = get_or_create_default_user_id()
    event, external = uuid4(), str(uuid4())
    at = "2026-11-23T14:00:00+03:00"
    with db_connection() as conn:
        from app.director.valuation import parse_rates
        day, rates = parse_rates(b'<ValCurs Date="27.11.2026"><Valute><CharCode>USD</CharCode><Nominal>1</Nominal><Value>100,00</Value></Valute><Valute><CharCode>EUR</CharCode><Nominal>1</Nominal><Value>110,00</Value></Valute><Valute><CharCode>AMD</CharCode><Nominal>100</Nominal><Value>25,00</Value></Valute></ValCurs>')
        assert rates["AMD"] == .25
        conn.execute("INSERT INTO wealth_exchange_rates VALUES(true,%s,%s,now()) ON CONFLICT(singleton) DO UPDATE SET rates=excluded.rates,checked_at=now()",
                     (day, json.dumps(rates)))
        conn.execute("""INSERT INTO bank_category_mapping(user_id,bank_key,raw_bank_category)
                        VALUES(%s,'vtb','SMS · Покупки QA')""", (owner,))
        for _ in range(2):
            conn.execute("""INSERT INTO sms_events VALUES(%s,%s,'vtb',%s,-35000)
                            ON CONFLICT DO NOTHING""", (owner, event, at))
        conn.execute("INSERT INTO sms_events VALUES(%s,%s,'tbank',%s,500000)", (owner, uuid4(), at))
        req = conn.execute("""INSERT INTO parsing_requests(user_id,source,title,status)
                              VALUES(%s,'vtb','Контроль','approved') RETURNING id""", (owner,)).fetchone()[0]
        conn.execute("""INSERT INTO parsing_request_items(request_id,external_id,occurred_at,amount)
                        VALUES(%s,%s,%s,-350)""", (req, external, at))
        conn.execute("""INSERT INTO transactions(user_id,external_id,occurred_at,amount,currency,category)
                        VALUES(%s,%s,%s,-350,'RUB','Покупки')""", (owner, external, at))
        budget = {"rowsByYear":{"2026":[{"id":"exp-test","kind":"line","months":[None]*9+[350,None,None]}]}}
        state = {"keys":{"finance-budget-store":json.dumps(budget)}}
        conn.execute("INSERT INTO user_app_state(user_id,state) VALUES(%s,%s)", (owner,json.dumps(state)))
        report = conn.execute(Path("scripts/wave1-baseline.sql").read_text()).fetchone()[0]
        assert sum(x["events"] for x in report["sms_totals"]) == 2
        assert sum(x["income_kopecks"] for x in report["sms_totals"]) == 500000
        assert sum(x["expense_kopecks"] for x in report["sms_totals"]) == 35000
        assert report["possible_overlaps"][0]["candidates"] == 1
        assert report["booked_totals"][0]["expense"] == 350
        assert report["manual_fact_cells"][0]["actual"] == 350
        assert report["manual_fact_cells"][0]["month_index"] == 9
        assert report["statement_checks"][0]["matched_by_external_id"] == 1
        conn.execute("""INSERT INTO tinvest_accounts(user_id,account_id,name,total,currency)
                        VALUES(%s,'qa-account','Тестовый ИИС',10000,'rub')""",(owner,))
        conn.execute("""INSERT INTO tinvest_accounts(user_id,account_id,name,total,currency)
                        VALUES(%s,'qa-car','На машину',40000,'rub')""",(owner,))
        conn.execute("""UPDATE tinvest_accounts SET asset_classes='{"bonds":"30000","shares":"10000"}'
                        WHERE user_id=%s AND account_id='qa-car'""", (owner,))
        conn.execute("""INSERT INTO tinvest_movements(user_id,account_id,operation_id,occurred_at,
                           operation_type,name,ticker,amount,currency)
                        SELECT %s,'qa-account',i::text,%s::timestamptz - i*interval '1 day',
                           CASE WHEN i=51 THEN 'OPERATION_TYPE_DIVIDEND' ELSE 'OPERATION_TYPE_BUY' END,
                           CASE WHEN i=51 THEN 'Дивиденды' ELSE 'Покупка' END,
                           CASE WHEN i=51 THEN 'QAOLD' ELSE 'QABUY' END,
                           CASE WHEN i=51 THEN 300 ELSE -i END,'rub'
                        FROM generate_series(1,51) i""", (owner, at))
        conn.execute("UPDATE sms_events SET budget_line_id='food' WHERE user_id=%s AND event_id=%s", (owner, event))
        conn.execute("""INSERT INTO sms_events(user_id,event_id,bank,received_at,kopecks,budget_line_id)
                        VALUES(%s,%s,'vtb','2026-10-31T23:59:00+03:00',-8575,'medicine')""", (owner, uuid4()))
        # Two labels for the same VTB account; the later snapshot is authoritative.
        conn.execute("""UPDATE sms_events SET card_suffix=CASE WHEN event_id=%s THEN '1646' ELSE '2674' END,
                        balance_kopecks=CASE WHEN event_id=%s THEN 0 ELSE 125000 END
                        WHERE user_id=%s AND bank='vtb'""", (event,event,owner))
        # These categories were explicitly created for the isolated mapping workflow.
        from app.budget_categories_catalog import BUDGET_CATEGORY_CATALOG
        for category in BUDGET_CATEGORY_CATALOG:
            if category["id"] in {"restaurants", "income-extra", "transport"}:
                conn.execute("INSERT INTO owner_budget_categories(user_id,line_id,title,flow) VALUES(%s,%s,%s,%s)",
                             (owner,category["id"],category["title"],category["flow"]))
        # The UI checks start with a fresh browser, independent of local budget fixtures.
        conn.execute("DELETE FROM user_app_state WHERE user_id=%s", (owner,))


if __name__ == "__main__":
    main()
