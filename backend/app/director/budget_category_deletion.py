"""Retire budget categories per owner, preserving bookings and confirmed monthly totals."""
import json
from decimal import Decimal

from fastapi import HTTPException

from app.budget_categories_catalog import owner_budget_categories
from app.director.sms_sources import lock_classification

PROTECTED = {"income", "expenses", "budget:balance", "inc-unmapped", "exp-unmapped", "own-transfer", "uncategorized", "plan-inc-unmapped", "plan-exp-unmapped"}


def merge_confirmed_facts(conn, owner, ids, destination):
    # A confirmed fact includes receipts up to its own confirmation date. Rebase
    # both sides at one instant before changing their historical classifications.
    conn.execute("""WITH months AS (
        SELECT DISTINCT month FROM director_period_values
        WHERE user_id=%(owner)s AND scope='budget' AND metric='fact' AND target=ANY(%(targets)s)
    ), receipts AS (
        SELECT coalesce(budget_line_id, CASE WHEN kopecks>0 THEN 'inc-unmapped' ELSE 'exp-unmapped' END) AS target,
               date_trunc('month',received_at AT TIME ZONE 'Europe/Moscow')::date AS month,
               abs(kopecks)::numeric/100 AS amount,received_at
        FROM sms_events WHERE user_id=%(owner)s AND received_at<=statement_timestamp()
    ), parts AS (
        SELECT m.month,t.target,coalesce(v.amount,0) +
            coalesce(sum(e.amount) FILTER (WHERE v.confirmed_at IS NULL OR e.received_at>v.confirmed_at),0) AS total
        FROM months m CROSS JOIN unnest(%(targets)s::text[]) AS t(target)
        LEFT JOIN director_period_values v ON v.user_id=%(owner)s AND v.scope='budget' AND v.metric='fact'
            AND v.target=t.target AND v.month=m.month
        LEFT JOIN receipts e ON e.target=t.target AND e.month=m.month
        GROUP BY m.month,t.target,v.amount,v.confirmed_at
    )
    INSERT INTO director_period_values(user_id,scope,target,month,metric,amount,confirmed_at)
    SELECT %(owner)s,'budget',%(dest)s,month,'fact',sum(total),statement_timestamp() FROM parts GROUP BY month
    ON CONFLICT(user_id,scope,target,month,metric) DO UPDATE SET amount=excluded.amount,confirmed_at=excluded.confirmed_at
    """, {"owner":owner, "targets":[*ids,destination], "dest":destination})
    conn.execute("""DELETE FROM director_period_values WHERE user_id=%s AND scope='budget'
        AND metric='fact' AND target=ANY(%s)""", (owner, ids))


def merge_plans(conn, owner, ids, destination):
    # A director plan replaces the manual cell for that category. Keep that
    # precedence when several cells become one.
    targets = [*ids, destination]
    overrides = conn.execute("""SELECT month,target,amount FROM director_period_values
        WHERE user_id=%s AND scope='budget' AND metric='plan' AND target=ANY(%s)""",(owner,targets)).fetchall()
    if not overrides:
        return
    state = conn.execute("SELECT state FROM user_app_state WHERE user_id=%s",(owner,)).fetchone()
    saved = json.loads(state[0].get("keys",{}).get("finance-budget-store","{}")) if state else {}
    months = {}
    for month,key,value in overrides:
        months.setdefault(month,{})[key] = value
    for month,values in months.items():
        year = month.year - (month.month == 1)
        index = (month.month - 2) % 12
        for row in saved.get("rowsByYear",{}).get(str(year),[]):
            key = row["id"]
            if key in targets and key not in values and row.get("kind") == "line":
                cells = row["months"]
                pos = index - (len(cells) == 11)
                if 0 <= pos < len(cells):
                    values[key] = Decimal(str(cells[pos] or 0))
        conn.execute("""INSERT INTO director_period_values(user_id,scope,target,month,metric,amount)
            VALUES (%s,'budget',%s,%s,'plan',%s) ON CONFLICT(user_id,scope,target,month,metric)
            DO UPDATE SET amount=excluded.amount, cleared=false, confirmed_at=clock_timestamp()""",(owner,destination,month,sum(values.values())))
    conn.execute("DELETE FROM director_period_values WHERE user_id=%s AND scope='budget' AND metric='plan' AND target=ANY(%s)",(owner,ids))


def delete_categories(conn, owner, line_id, flow, children):
    lock_classification(conn, owner)
    catalog = owner_budget_categories(conn, owner)
    ids = {line_id, *children}
    # Include children created on another device after the budget table was loaded.
    while True:
        more = {key for key, row in catalog.items() if row.get("parent_id") in ids} - ids
        if not more:
            break
        ids.update(more)
    if ids & PROTECTED or any(key in catalog and catalog[key]["flow"] != flow for key in ids):
        raise HTTPException(422, "Эти строки нельзя удалить вместе")
    known = dict(conn.execute("SELECT line_id,flow FROM deleted_budget_categories WHERE user_id=%s",(owner,)).fetchall())
    if any(key in known and known[key] != flow for key in ids):
        raise HTTPException(409, "Направление категории изменилось")
    ids = sorted(ids - known.keys())
    if not ids:
        return {"ok": True}
    dest = "inc-unmapped" if flow == "income" else "exp-unmapped"
    merge_plans(conn, owner, ids, dest)
    merge_confirmed_facts(conn, owner, ids, dest)
    conn.execute("""UPDATE sms_events SET budget_line_id=CASE WHEN kopecks>0 THEN 'inc-unmapped' ELSE 'exp-unmapped' END
                    WHERE user_id=%s AND budget_line_id=ANY(%s)""",(owner,ids))
    # Keep rules pointing to the unmarked bucket, including on replay of an old SMS.
    conn.execute("UPDATE sms_counterparty_rules SET line_id=%s WHERE user_id=%s AND line_id=ANY(%s)",(dest,owner,ids))
    conn.execute("""UPDATE bank_category_mapping SET internal_budget_line_id=%s
                    WHERE user_id=%s AND internal_budget_line_id=ANY(%s)""",(dest,owner,ids))
    conn.execute("""UPDATE transactions t SET category=CASE WHEN t.amount>0 THEN %s ELSE %s END
        WHERE t.user_id=%s AND EXISTS (SELECT 1 FROM parsing_request_items i JOIN parsing_requests r ON r.id=i.request_id
            WHERE r.user_id=t.user_id AND i.external_id=t.external_id AND r.status='approved' AND i.item_status='new' AND i.mapped_budget_line_id=ANY(%s))""",
        (catalog["inc-unmapped"]["title"],catalog["exp-unmapped"]["title"],owner,ids))
    conn.execute("""UPDATE parsing_request_items i SET mapped_budget_line_id=CASE WHEN i.amount>0 THEN 'inc-unmapped' ELSE 'exp-unmapped' END,
        mapped_category=CASE WHEN i.amount>0 THEN %s ELSE %s END FROM parsing_requests r
        WHERE i.request_id=r.id AND r.user_id=%s AND i.mapped_budget_line_id=ANY(%s)""",
        (catalog["inc-unmapped"]["title"],catalog["exp-unmapped"]["title"],owner,ids))
    conn.execute("DELETE FROM owner_budget_categories WHERE user_id=%s AND line_id=ANY(%s)",(owner,ids))
    conn.execute("""INSERT INTO deleted_budget_categories(user_id,line_id,flow)
                    SELECT %s,unnest(%s::text[]),%s""",(owner,ids,flow))
    return {"ok": True}
