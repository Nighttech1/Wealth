"""Pre-encoded, owner-scoped response for the authenticated balance endpoint."""
import gzip
from collections import OrderedDict
from dataclasses import dataclass
from hashlib import sha256
from threading import Lock
from time import monotonic
from uuid import UUID

from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse, Response


def revision(conn, owner):
    # The clock boundary also matters when an imported movement is future-dated.
    row = conn.execute("""SELECT ARRAY(SELECT revision FROM wealth_balance_read_revisions ORDER BY source_table),
            (SELECT max(occurred_at) FROM tinvest_movements WHERE user_id=%s AND occurred_at <= now())""",
            (owner,)).fetchone()
    # A status can expire without a write. Query the next boundary for both
    # broker and bank observations, including a change of the planning month.
    freshness = conn.execute("""WITH policy AS (
          SELECT coalesce((SELECT interval_minutes FROM wealth_sync_schedule WHERE user_id=%s),60) AS minutes
        ), stamps AS (
          SELECT (cash_availability->>'observed_at')::timestamptz AS stamp FROM tinvest_accounts
            WHERE user_id=%s AND active
          UNION ALL
          SELECT max(received_at) FROM sms_events WHERE user_id=%s AND balance_kopecks IS NOT NULL
            AND card_suffix IS NOT NULL GROUP BY bank,card_suffix
        ) SELECT minutes, date_trunc('month',now() AT TIME ZONE 'Europe/Moscow'),
           (SELECT min(stamp) FROM stamps WHERE stamp>now()-make_interval(mins=>minutes+5))
          FROM policy""", (owner,owner,owner)).fetchone()
    return tuple(row[0]), row[1], tuple(freshness)


@dataclass
class Snapshot:
    version: tuple
    etag: str
    raw: bytes
    compressed: bytes
    expires: float


# Wealth currently serves a single owner. Bound both stored owners and the number
# of builders; release database connections while waiting for an active build.
_snapshots = OrderedDict()
_guard = Lock()
_builders = [Lock() for _ in range(8)]


def read_snapshot(owner: UUID, read_version, build) -> Snapshot:
    with _builders[hash(owner) % len(_builders)]:
        version = read_version()
        with _guard:
            cached = _snapshots.get(owner)
            if cached and cached.version == version and monotonic() < cached.expires:
                _snapshots.move_to_end(owner)
                return cached
        version, payload = build()
        raw = JSONResponse(jsonable_encoder(payload)).body
        tag = 'W/"' + sha256(raw).hexdigest() + '"'
        result = Snapshot(version, tag, raw, gzip.compress(raw, compresslevel=3, mtime=0), monotonic()+3600)
        with _guard:
            _snapshots[owner] = result
            _snapshots.move_to_end(owner)
            if len(_snapshots) > 4:
                _snapshots.popitem(last=False)
        return result


def snapshot_response(snapshot, headers):
    common = {"ETag": snapshot.etag, "Cache-Control": "no-store", "Vary": "Authorization, Cookie, Accept-Encoding"}
    if snapshot.etag in [value.strip() for value in headers.get("if-none-match", "").split(",")]:
        return Response(status_code=304, headers=common)
    gzip_allowed = False
    for encoding in headers.get("accept-encoding", "").lower().split(","):
        token, _, weight = encoding.strip().partition(";")
        if token.strip() == "gzip":
            try:
                gzip_allowed = float(weight.strip().removeprefix("q=") or "1") > 0
            except ValueError:
                pass
    if gzip_allowed and len(snapshot.raw) > 1024:
        return Response(snapshot.compressed, media_type="application/json", headers={**common, "Content-Encoding":"gzip"})
    return Response(snapshot.raw, media_type="application/json", headers=common)
