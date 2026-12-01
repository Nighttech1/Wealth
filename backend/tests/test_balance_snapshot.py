from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
import gzip
import os
import time
from uuid import uuid4

import pytest
from app.director.balance_snapshot import read_snapshot, snapshot_response


def test_scoped_snapshot_reuses_matching_revision_and_invalidates_changes():
    owner = uuid4()
    revision = [1]
    builds = []

    def build():
        builds.append(1)
        time.sleep(.02)
        return revision[0], {"items": [{"value": Decimal("12.34"), "observed": date(2026,1,1)}] * 200}

    def read():
        return read_snapshot(owner, lambda: revision[0], build)

    with ThreadPoolExecutor(max_workers=4) as pool:
        snapshots = list(pool.map(lambda _:read(), range(4)))
    result = snapshots[0]
    assert all(snap is result for snap in snapshots)
    assert len(builds) == 1
    assert gzip.decompress(result.compressed) == result.raw
    assert snapshot_response(result, {"accept-encoding":"gzip;q=0.02"}).body == result.compressed
    assert snapshot_response(result, {"accept-encoding":"gzip;q=0.0"}).body == result.raw
    assert snapshot_response(result, {"if-none-match":result.etag}).status_code == 304
    assert snapshot_response(result, {}).headers["Cache-Control"] == "no-store"
    revision[0] += 1
    assert read() is not result
    second_owner = read_snapshot(uuid4(), lambda:revision[0], lambda:(revision[0], {"items":[]}))
    assert second_owner.raw != result.raw


@pytest.mark.skipif(os.getenv("WEALTH_QA_DATABASE") != "fixture", reason="release database")
def test_balance_input_revision_rolls_back_and_is_visible_only_after_commit():
    from app.db import db_connection
    from app.director.balance_snapshot import revision
    from app.user_context import get_or_create_default_user_id
    owner = get_or_create_default_user_id()
    source = "qa-" + str(uuid4())
    with db_connection() as observer, db_connection() as writer:
        old = revision(observer, owner)
        writer.execute("INSERT INTO wealth_source_links VALUES (%s,%s,'@skip')", (owner,source))
        assert revision(writer, owner) != old
        assert revision(observer, owner) == old
        writer.rollback()
        assert revision(observer, owner) == old
        writer.execute("INSERT INTO wealth_source_links VALUES (%s,%s,'@skip')", (owner,source))
        writer.commit()
        assert revision(observer, owner) != old
        writer.execute("DELETE FROM wealth_source_links WHERE user_id=%s AND source_id=%s",(owner,source))


@pytest.mark.skipif(os.getenv("WEALTH_QA_DATABASE") != "fixture", reason="release database")
def test_cached_ledger_requires_owner_and_updates_after_sms(monkeypatch):
    from fastapi.testclient import TestClient
    from app.db import db_connection
    from app.main import app
    from app.user_context import get_or_create_default_user_id
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", "fixture-readonly-owner-password")
    owner = get_or_create_default_user_id()
    client = TestClient(app)
    url = "/api/v1/director/tinvest/balances"
    auth = ("owner","fixture-readonly-owner-password")
    first = client.get(url, auth=auth)
    assert first.status_code == 200
    tag = first.headers["ETag"]
    assert client.get(url, headers={"If-None-Match":tag}).status_code == 401
    assert client.get(url, auth=auth, headers={"If-None-Match":tag}).status_code == 304
    event_id = uuid4()
    try:
        with db_connection() as conn:
            conn.execute("""INSERT INTO sms_events(user_id,event_id,bank,received_at,kopecks,card_suffix,balance_kopecks)
                VALUES(%s,%s,'vtb',now(),-235,'9874',87765)""",(owner,event_id))
        changed = client.get(url, auth=auth, headers={"If-None-Match":tag})
        assert changed.status_code == 200 and changed.headers["ETag"] != tag
        assert any(s["id"] == "vtb:9874" for s in changed.json()["items"])
    finally:
        with db_connection() as conn:
            conn.execute("DELETE FROM sms_events WHERE user_id=%s AND event_id=%s",(owner,event_id))
