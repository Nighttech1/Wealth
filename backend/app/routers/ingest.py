from fastapi import APIRouter, Depends, HTTPException

from app.auth import verify_ingest_token
from app.db import db_connection
from app.models import IngestionPayload, IngestResponse
from app.services.bank_parser_settings import get_bank_parser_enabled
from app.services.ingest_service import ingest_sync
from app.services.vtb_ingest_service import VtbIngestPayload, ingest_vtb
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/ingest", tags=["ingest"])


@router.get("/parser-status")
def ingest_parser_status(_token: str = Depends(verify_ingest_token)) -> dict[str, bool]:
    """Для Tampermonkey: можно ли отправлять данные с банковского сайта."""
    user_id = get_or_create_default_user_id()
    with db_connection() as conn:
        enabled = get_bank_parser_enabled(conn, user_id)
    return {"enabled": enabled}


@router.post("/sync", response_model=IngestResponse)
def ingest_sync_endpoint(
    payload: IngestionPayload,
    _token: str = Depends(verify_ingest_token),
) -> IngestResponse:
    with db_connection() as conn:
        return ingest_sync(conn, payload)


@router.post("/vtb", response_model=IngestResponse)
def ingest_vtb_endpoint(
    payload: VtbIngestPayload,
    _token: str = Depends(verify_ingest_token),
) -> IngestResponse:
    user_id = payload.user_id or get_or_create_default_user_id()
    with db_connection() as conn:
        return ingest_vtb(conn, user_id, payload)
