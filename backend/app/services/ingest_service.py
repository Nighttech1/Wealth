import json
from uuid import UUID

from psycopg import Connection
from psycopg.rows import dict_row

from app.adapters import AdapterFactory
from app.models import IngestionPayload, IngestResponse, TransactionModel


def _save_raw_lake(conn: Connection, payload: IngestionPayload) -> UUID:
    row = conn.execute(
        """
        INSERT INTO public.raw_data_lake (user_id, source, payload)
        VALUES (%s, %s, %s::jsonb)
        RETURNING id
        """,
        (payload.user_id, payload.source, json.dumps(payload.raw_data)),
    ).fetchone()
    if not row:
        raise RuntimeError("raw_data_lake insert failed")
    return row[0]


def _upsert_transactions(
    conn: Connection, user_id: UUID, transactions: list[TransactionModel]
) -> tuple[int, int]:
    processed = len(transactions)
    inserted = 0
    for tx in transactions:
        cur = conn.execute(
            """
            INSERT INTO public.transactions
              (user_id, external_id, amount, currency, category, occurred_at)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (user_id, external_id) DO NOTHING
            """,
            (
                user_id,
                tx.external_id,
                tx.amount,
                tx.currency,
                tx.category,
                tx.occurred_at,
            ),
        )
        if cur.rowcount and cur.rowcount > 0:
            inserted += 1
    return processed, inserted


def ingest_sync(conn: Connection, payload: IngestionPayload) -> IngestResponse:
    user = conn.execute(
        "SELECT id FROM public.users WHERE id = %s",
        (payload.user_id,),
        prepare=False,
    ).fetchone()
    if not user:
        return IngestResponse(status="error", message="user_id not found")

    raw_id = _save_raw_lake(conn, payload)
    try:
        adapter = AdapterFactory.get_adapter(payload.source)
        normalized = adapter.normalize(payload.raw_data)
    except ValueError as exc:
        conn.commit()
        return IngestResponse(
            status="error",
            raw_lake_id=raw_id,
            message=str(exc),
        )

    processed, inserted = _upsert_transactions(conn, payload.user_id, normalized)
    conn.commit()
    return IngestResponse(
        status="success",
        raw_lake_id=raw_id,
        processed=processed,
        inserted=inserted,
    )


def count_transactions(conn: Connection, user_id: UUID, external_id: str) -> int:
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT COUNT(*) AS c FROM public.transactions
            WHERE user_id = %s AND external_id = %s
            """,
            (user_id, external_id),
        )
        row = cur.fetchone()
        return int(row["c"]) if row else 0
