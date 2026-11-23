import logging
import time

from app.db import db_connection
from app.director.tinvest import BrokerError, client, encryption_key, sync


def run_due():
    with db_connection() as conn:
        row = conn.execute("""SELECT user_id,last_sync FROM tinvest_connections
            WHERE next_sync<=now() ORDER BY next_sync LIMIT 1 FOR UPDATE SKIP LOCKED""").fetchone()
        if not row:
            return False
        owner, previous = row
        try:
            with conn.transaction():
                token = conn.execute("SELECT pgp_sym_decrypt(token_cipher,%s) FROM tinvest_connections WHERE user_id=%s",
                                     (encryption_key(), owner)).fetchone()[0]
                with client(token) as bank:
                    sync(conn, owner, bank, previous)
            conn.execute("""UPDATE tinvest_connections SET last_sync=now(),next_sync=now()+interval '1 hour',
                            error=NULL WHERE user_id=%s""", (owner,))
        except Exception as exc:
            message = str(exc) if isinstance(exc, BrokerError) else "Не удалось обновить портфель. Повтор через 5 минут."
            logging.warning("Investment sync deferred (%s)", type(exc).__name__)
            conn.execute("""UPDATE tinvest_connections SET next_sync=now()+interval '5 minutes',error=%s
                            WHERE user_id=%s""", (message, owner))
        return True


if __name__ == "__main__":
    while True:
        try:
            if run_due():
                continue
        except Exception as exc:
            logging.warning("Investment scheduler unavailable (%s)", type(exc).__name__)
        time.sleep(20)
