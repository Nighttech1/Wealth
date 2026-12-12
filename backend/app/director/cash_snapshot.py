"""Cash evidence from the regular owner-scoped broker synchronization."""
from datetime import datetime, timezone
from hashlib import sha256
import json
from uuid import uuid4

from psycopg.types.json import Jsonb

from app.db import db_connection


def request_refresh(owner):
    with db_connection() as conn:
        row = conn.execute("""UPDATE tinvest_connections SET next_sync=least(next_sync,now())
            WHERE user_id=%s RETURNING next_sync""", (owner,)).fetchone()
    if not row:
        return {"reply": "Т-Инвестиции не подключены.", "queued": False}
    return {"reply": "Обновление поставлено в очередь. После синхронизации запроси «Свободные рубли» и проверь время.",
            "queued": True}


def missing(status, reason, source):
    return dict(kopecks=None, status=status, source=source, reason=reason)


def snapshot(data, previous, revision, observed, attempt):
    record = dict(data, revision=revision, observed_at=observed, last_attempt_at=attempt)
    for key in ("buy", "withdraw"):
        metric = dict(record[key])
        last = (previous or {}).get(key) or {}
        if metric["status"] not in ("ok", "restricted"):
            success = last.get("last_success")
            if last.get("status") in ("ok", "restricted") and last.get("kopecks") is not None:
                success = {"kopecks": last["kopecks"], "observed_at": previous["observed_at"]}
            if success:
                metric["last_success"] = success
        record[key] = metric
    return record


def unavailable(status, reason):
    return dict(currency="RUB", buy=missing(status, reason, "broker_positions"),
                withdraw=missing(status, reason, "broker_withdraw_limits"),
                withdraw_tax_status="not_confirmed", debt_kopecks=None, adjustments=[])


def record_failure(conn, owner):
    # The failed import has rolled back to its savepoint. Retain the previous
    # successful amounts as history only, including through repeated failures.
    attempt = datetime.now(timezone.utc).isoformat()
    revision = str(uuid4())
    for aid, previous in conn.execute("""SELECT account_id,cash_availability FROM tinvest_accounts
            WHERE user_id=%s AND active FOR UPDATE""", (owner,)).fetchall():
        data = unavailable("error", "Ошибка синхронизации брокера. Обнови данные.")
        record = snapshot(data, previous, revision, None, attempt)
        conn.execute("""UPDATE tinvest_accounts SET cash_availability=%s
              WHERE user_id=%s AND account_id=%s""", (Jsonb(record), owner, aid))


def purpose_label(item):
    if item["origin"] != "broker":
        return "Не распределено"
    if item.get("purpose") == "car":
        return "Машина 2027"
    if item.get("purpose") == "mortgage":
        return "ИИС · ипотека 2031"
    name = item["name"].casefold().strip()
    if name == "подушка":
        return "Подушка"
    if "на машину" in name:
        return "Машина 2027"
    if "ипотек" in name and item.get("account_type") == "ACCOUNT_TYPE_TINKOFF_IIS":
        return "ИИС · ипотека 2031"
    return "Не распределено"


def attach_cash(cur, owner, items):
    # now() is the transaction's reference time, shared with cache validation.
    schedule = cur.execute("""SELECT coalesce((SELECT interval_minutes FROM wealth_sync_schedule
        WHERE user_id=%s),60) AS minutes,now() AS as_of""", (owner,)).fetchone()
    plans = cur.execute("""SELECT reserve_id,reserve_account,amount,broker_order_id
        FROM wealth_monthly_trade_plan WHERE user_id=%s AND side='покупка'
        AND month=date_trunc('month',now() AT TIME ZONE 'Europe/Moscow')::date ORDER BY reserve_id""",
        (owner,)).fetchall()
    unassigned = sum(int(p["amount"]*100) for p in plans if not p["reserve_account"] and not p["broker_order_id"])
    for item in items:
        data = item.pop("cash_availability", None)
        if item["origin"] != "broker":
            stamp = item["observed_at"].isoformat()
            data = unavailable("unknown", "Из SMS известен остаток, доступность собственных денег не подтверждена.")
            data.update(observed_at=stamp, last_attempt_at=stamp, bank_balance_kopecks=int(item["amount"]*100),
                        bank_status="ok", revision=stamp)
        elif not data:
            data = unavailable("unknown", "Исторический снимок без лимитов. Обнови свободные рубли.")
            data.update(observed_at=None, last_attempt_at=None, revision=None)
        label = purpose_label(item)
        rows = [p for p in plans if item["id"] == "broker:"+str(p["reserve_account"])]
        item["cash_availability"] = project(data, label, rows, unassigned, schedule)


def project(data, label, rows, unassigned, schedule):
    ttl = schedule["minutes"]*60 + 300
    observed = data.get("observed_at")
    result = dict(data, purpose_label=label, ttl_seconds=ttl)
    if observed and (schedule["as_of"]-datetime.fromisoformat(observed)).total_seconds() >= ttl:
        if "bank_status" in result:
            result["bank_status"] = "stale"
        else:
            stale = unavailable("stale", "Истёк срок снимка. Обнови свободные рубли.")
            for key in ("buy","withdraw"):
                if data[key]["status"] in ("ok","restricted"):
                    result[key] = snapshot(stale, data, data["revision"], None, data["last_attempt_at"])[key]
            result["debt_kopecks"] = None
    reserved = sum(int(row["amount"]*100) for row in rows if not row["broker_order_id"])
    result["reserves"] = [{"id":str(row["reserve_id"]), "kopecks":int(row["amount"]*100),
                           "linked_to_order":bool(row["broker_order_id"])} for row in rows]
    result["plan_reserved_kopecks"] = reserved
    result["unassigned_plan_kopecks"] = unassigned
    buy = result["buy"]["kopecks"]
    result["for_new_plan_kopecks"] = max(0, buy-reserved) if buy is not None else None
    result["state_revision"] = sha256(json.dumps(result, sort_keys=True).encode()).hexdigest()
    return result
