"""VPS acceptance check using a disposable test user and its own pairing code."""
import secrets
from datetime import UTC, datetime
from uuid import uuid4

import httpx
from app.db import db_connection
from app.director.sms import digest


def main(base_url="https://wealth.nighttech.ru/api/v1/director/sms/"):
    user = uuid4()
    value = secrets.token_urlsafe(24)
    with db_connection() as conn:
        conn.execute("INSERT INTO users(id,email) VALUES(%s,%s)", (user, f"sms-check-{user}@example.invalid"))
        conn.execute("""INSERT INTO sms_devices(user_id,pairing_hash,expires_at)
                     VALUES (%s,%s,now()+interval '1 minute')""", (user, digest(value)))
    try:
        with httpx.Client(base_url=base_url, timeout=15) as client:
            result = client.post("pair", json={"code":value})
            result.raise_for_status()
            headers = {"Authorization":"Bearer " + result.json()["token"]}
            if client.get("sources", headers=headers).status_code not in (303, 401, 403):
                raise RuntimeError("The SMS device must not be able to read owner payment sources")
            event = {"event_id": str(uuid4()), "bank":"vtb", "received_at":datetime.now(UTC).isoformat(), "kopecks":-100}
            enriched = {**event, "counterparty_kind":"merchant", "counterparty":"QA Market"}
            for payload in (event, enriched, event):
                response = client.post("events", json=payload, headers=headers)
                response.raise_for_status()
                if response.json().get("ok") is not True:
                    raise RuntimeError("SMS endpoint did not acknowledge the event")
            with db_connection() as conn:
                records = conn.execute("""SELECT counterparty_kind, counterparty FROM sms_events
                    WHERE user_id=%s AND kopecks=-100""", (user,)).fetchall()
                if records != [("merchant", "QA Market")]:
                    raise RuntimeError("SMS replay failed to preserve the recognized merchant")
    finally:
        with db_connection() as conn:
            conn.execute("DELETE FROM users WHERE id=%s", (user,))
    print("Public HTTPS pairing, delivery and retry verified")


if __name__ == "__main__":
    main()
