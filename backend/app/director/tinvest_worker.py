import logging
import time

from app.director.valuation import get_rates
from app.director.cash_snapshot import record_failure
from app.db import db_connection
from app.director.tinvest import BrokerError, client, encryption_key, sync


def run_due():
    with db_connection() as conn:
        # Also register owners created after the migration, even without an investment connection.
        conn.execute("""INSERT INTO wealth_sync_schedule(user_id)
            SELECT id FROM users u WHERE NOT EXISTS (
                SELECT 1 FROM wealth_sync_schedule s WHERE s.user_id=u.id)
            ON CONFLICT DO NOTHING""")
        row = conn.execute("""SELECT s.user_id, s.interval_minutes FROM wealth_sync_schedule s
            LEFT JOIN tinvest_connections b ON b.user_id=s.user_id
            WHERE least(s.next_sync,b.next_sync)<=now()
            ORDER BY least(s.next_sync,b.next_sync) LIMIT 1 FOR UPDATE OF s SKIP LOCKED""").fetchone()
        if not row:
            return False
        owner, minutes = row
        errors = []
        broker = conn.execute("""SELECT last_sync FROM tinvest_connections
            WHERE user_id=%s FOR UPDATE""", (owner,)).fetchone()
        if broker:
            try:
                with conn.transaction():
                    token = conn.execute("""SELECT pgp_sym_decrypt(token_cipher,%s)
                        FROM tinvest_connections WHERE user_id=%s""", (encryption_key(), owner)).fetchone()[0]
                    with client(token) as bank:
                        sync(conn, owner, bank, broker[0])
                conn.execute("""UPDATE tinvest_connections SET last_sync=clock_timestamp(),
                    next_sync=clock_timestamp()+make_interval(mins => %s),error=NULL
                    WHERE user_id=%s""", (minutes, owner))
            except Exception as exc:
                message = str(exc) if isinstance(exc, BrokerError) else "Не удалось обновить портфель."
                logging.warning("Investment sync deferred (%s)", type(exc).__name__)
                conn.execute("""UPDATE tinvest_connections SET next_sync=clock_timestamp()+interval '5 minutes',
                    error=%s WHERE user_id=%s""", (message, owner))
                record_failure(conn, owner)
                errors.append("Т-Инвестиции")
        # SMS and manual entries are already stored on receipt. Balances, budgets and goals
        # read those records directly. The central bank is the other pull-based data source.
        if get_rates(owner, refresh=True)["stale"]:
            errors.append("Курсы ЦБ")
        conn.execute("""UPDATE wealth_sync_schedule SET last_attempt=clock_timestamp(),
            last_success=CASE WHEN %s THEN last_success ELSE clock_timestamp() END,
            error=%s, next_sync=clock_timestamp()+make_interval(mins => %s) WHERE user_id=%s""",
            (bool(errors), ", ".join(errors) or None, 5 if errors else minutes, owner))
        return True


if __name__ == "__main__":
    while True:
        try:
            if run_due():
                continue
        except Exception as exc:
            logging.warning("Investment scheduler unavailable (%s)", type(exc).__name__)
        time.sleep(20)
