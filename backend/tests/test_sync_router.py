"""Тесты синхронизации user_app_state."""

from __future__ import annotations

from datetime import datetime, timezone

import os
import pytest
from psycopg import connect

from app.services import user_app_state_service as svc
from app.user_context import get_or_create_default_user_id


@pytest.fixture(autouse=True)
def clean_user_app_state():
    uid = get_or_create_default_user_id()
    dsn = os.environ.get("DATABASE_URL")
    if dsn:
        with connect(dsn) as conn:
            conn.execute("DELETE FROM public.user_app_state WHERE user_id = %s", (uid,))
            conn.commit()
    yield


def test_filter_finance_keys():
    raw = {
        "finance-portfolio": "[]",
        "other": "x",
        "finance-budget": "{}",
        123: "bad",
    }
    out = svc.filter_finance_keys(raw)  # type: ignore[arg-type]
    assert out == {"finance-portfolio": "[]", "finance-budget": "{}"}


def test_upsert_conflict_when_server_newer(client):
    t_old = "2020-01-01T00:00:00Z"
    t_new = "2030-06-01T12:00:00Z"

    r1 = client.put(
        "/api/v1/sync/state",
        json={"keys": {"finance-portfolio": "v1"}, "updated_at": t_new},
    )
    assert r1.status_code == 200
    assert r1.json()["updated_at"] == t_new

    r2 = client.put(
        "/api/v1/sync/state",
        json={"keys": {"finance-portfolio": "stale"}, "updated_at": t_old},
    )
    assert r2.status_code == 409
    detail = r2.json()["detail"]
    assert detail["keys"]["finance-portfolio"] == "v1"
    assert detail["updated_at"] == t_new


def test_get_and_put_sync_state(client):
    ts = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    keys = {
        "finance-portfolio": '[{"id":"a1"}]',
        "finance-budget-store": '{"lines":[]}',
        "not-finance": "skip",
    }
    put = client.put("/api/v1/sync/state", json={"keys": keys, "updated_at": ts})
    assert put.status_code == 200
    body = put.json()
    assert body["ok"] is True
    assert "finance-portfolio" in body["keys"]
    assert "not-finance" not in body["keys"]

    get = client.get("/api/v1/sync/state")
    assert get.status_code == 200
    got = get.json()
    assert got["keys"]["finance-portfolio"] == keys["finance-portfolio"]
    assert got["updated_at"] == ts


def test_upsert_merges_keys_instead_of_replace(client):
    t1 = "2026-01-01T00:00:00Z"
    t2 = "2026-06-01T00:00:00Z"
    client.put(
        "/api/v1/sync/state",
        json={
            "keys": {
                "finance-portfolio": '{"netWorthRub":1}',
                "finance-budget-store": "{}",
            },
            "updated_at": t1,
        },
    )
    put = client.put(
        "/api/v1/sync/state",
        json={
            "keys": {
                "finance-portfolio": '{"netWorthRub":1}',
                "finance-budget-store": "{}",
                "finance-demo-wipe-version": "1",
            },
            "updated_at": t2,
        },
    )
    assert put.status_code == 200
    keys = put.json()["keys"]
    assert keys["finance-portfolio"] == '{"netWorthRub":1}'
    assert keys["finance-budget-store"] == "{}"
    assert keys["finance-demo-wipe-version"] == "1"


def test_reject_empty_push_when_server_has_data(client):
    t1 = "2026-01-01T00:00:00Z"
    t2 = "2026-06-01T00:00:00Z"
    client.put(
        "/api/v1/sync/state",
        json={
            "keys": {"finance-portfolio": '[{"id":"a"}]'},
            "updated_at": t1,
        },
    )
    empty = client.put(
        "/api/v1/sync/state",
        json={"keys": {"finance-demo-wipe-version": "1"}, "updated_at": t2},
    )
    assert empty.status_code == 409
    detail = empty.json()["detail"]
    assert detail["reason"] == "empty_push"
    assert detail["keys"]["finance-portfolio"] == '[{"id":"a"}]'


def test_reject_destructive_clear_of_portfolio(client):
    t1 = "2026-01-01T00:00:00Z"
    t2 = "2026-06-01T00:00:00Z"
    client.put(
        "/api/v1/sync/state",
        json={
            "keys": {"finance-portfolio": '[{"id":"a"}]'},
            "updated_at": t1,
        },
    )
    wipe = client.put(
        "/api/v1/sync/state",
        json={"keys": {"finance-portfolio": "[]"}, "updated_at": t2},
    )
    assert wipe.status_code == 409
    detail = wipe.json()["detail"]
    assert detail["reason"] == "destructive_clear"
    assert detail["keys"]["finance-portfolio"] == '[{"id":"a"}]'


def test_scheduled_sync_uses_revision_of_legacy_snapshot(db_user_id):
    from app.db import db_connection
    from app.services.user_app_state_service import get_user_app_state, upsert_user_app_state
    from psycopg.types.json import Jsonb

    portfolio = {"finance-portfolio": '{"items":[1]}'}
    with db_connection() as conn:
        conn.execute("INSERT INTO user_app_state(user_id,state) VALUES (%s,%s)",
                     (db_user_id, Jsonb({"keys": portfolio})))
    revision = get_user_app_state(db_user_id)["updated_at"]
    saved = upsert_user_app_state(db_user_id, portfolio, "2030-01-02T00:00:00Z", expected_revision=revision)
    assert not saved["conflict"]
    other = upsert_user_app_state(db_user_id, {"finance-portfolio": '{"items":[2]}'},
                                  "2030-01-03T00:00:00Z", expected_revision=revision)
    assert other["reason"] == "revision_changed"
    assert get_user_app_state(db_user_id)["keys"] == portfolio
