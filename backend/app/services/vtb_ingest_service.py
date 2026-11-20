import json
from datetime import datetime
from uuid import UUID

from psycopg import Connection
from pydantic import BaseModel, Field

from fastapi import HTTPException

from app.adapters.vtb_adapter import VtbAdapter
from app.bank_constants import BANK_KEY_VTB
from app.parsing_requests import create_request_from_transactions
from app.models import IngestResponse
from app.services.bank_parser_settings import get_bank_parser_enabled


class VtbIngestPayload(BaseModel):
    """Тело запроса от Tampermonkey (ВТБ Онлайн)."""

    user_id: UUID | None = None
    transactions: list[dict] = Field(default_factory=list)
    title: str | None = None


_vtb_adapter = VtbAdapter()


def _save_raw_lake(conn: Connection, user_id: UUID, payload: VtbIngestPayload) -> UUID:
    row = conn.execute(
        """
        INSERT INTO public.raw_data_lake (user_id, source, payload)
        VALUES (%s, %s, %s::jsonb)
        RETURNING id
        """,
        (user_id, BANK_KEY_VTB, json.dumps({"transactions": payload.transactions})),
    ).fetchone()
    if not row:
        raise RuntimeError("raw_data_lake insert failed")
    return row[0]


def _default_request_title() -> str:
    now = datetime.now()
    return f"втб онлайн {now.strftime('%d.%m.%y %H-%M')}"


def ingest_vtb(conn: Connection, user_id: UUID, payload: VtbIngestPayload) -> IngestResponse:
    user = conn.execute(
        "SELECT id FROM public.users WHERE id = %s",
        (user_id,),
        prepare=False,
    ).fetchone()
    if not user:
        return IngestResponse(status="error", message="user_id not found")

    if not get_bank_parser_enabled(conn, user_id):
        raise HTTPException(
            status_code=403,
            detail="Парсер банковских сайтов временно отключён в Wealth Symmetry",
        )

    raw_id = _save_raw_lake(conn, user_id, payload)
    normalized = _vtb_adapter.normalize({"transactions": payload.transactions})
    title = (payload.title or "").strip() or _default_request_title()

    request_id = create_request_from_transactions(
        conn,
        user_id,
        source=BANK_KEY_VTB,
        title=title,
        raw_lake_id=raw_id,
        bank_key=BANK_KEY_VTB,
        transactions=normalized,
        raw_items=payload.transactions,
    )
    conn.commit()

    with conn.cursor() as cur:
        cur.execute(
            "SELECT summary FROM public.parsing_requests WHERE id = %s",
            (request_id,),
        )
        summary_row = cur.fetchone()
    summary = summary_row[0] if summary_row else {}
    new_count = summary.get("new_count", 0) if isinstance(summary, dict) else 0

    return IngestResponse(
        status="success",
        raw_lake_id=raw_id,
        processed=len(normalized),
        inserted=0,
        parsing_request_id=request_id,
        message=f"Создана заявка парсинга ({new_count} новых операций)",
    )
