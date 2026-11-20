from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.db import db_connection
from app.parsing_requests import (
    ParsingRequestOut,
    ParsingRequestsListOut,
    approve_request,
    backfill_latest_vtb_request,
    get_request_detail,
    list_requests,
    reject_request,
)
from app.services.bank_parser_settings import get_bank_parser_enabled, set_bank_parser_enabled
from app.user_context import get_or_create_default_user_id

router = APIRouter(prefix="/api/v1/parsing", tags=["parsing"])


class ParserStatusIn(BaseModel):
    enabled: bool


class ParserStatusOut(BaseModel):
    enabled: bool


@router.get("/parser-status", response_model=ParserStatusOut)
def get_parser_status() -> ParserStatusOut:
    user_id = get_or_create_default_user_id()
    with db_connection() as conn:
        enabled = get_bank_parser_enabled(conn, user_id)
    return ParserStatusOut(enabled=enabled)


@router.put("/parser-status", response_model=ParserStatusOut)
def put_parser_status(body: ParserStatusIn) -> ParserStatusOut:
    user_id = get_or_create_default_user_id()
    with db_connection() as conn:
        set_bank_parser_enabled(conn, user_id, body.enabled)
        conn.commit()
        enabled = get_bank_parser_enabled(conn, user_id)
    return ParserStatusOut(enabled=enabled)


@router.get("/requests", response_model=ParsingRequestsListOut)
def get_parsing_requests() -> ParsingRequestsListOut:
    user_id = get_or_create_default_user_id()
    with db_connection() as conn:
        backfill_latest_vtb_request(conn, user_id)
        conn.commit()
        items = list_requests(conn, user_id)
    return ParsingRequestsListOut(requests=items)


@router.get("/requests/{request_id}", response_model=ParsingRequestOut)
def get_parsing_request(request_id: UUID) -> ParsingRequestOut:
    user_id = get_or_create_default_user_id()
    with db_connection() as conn:
        detail = get_request_detail(conn, user_id, request_id)
    if not detail:
        raise HTTPException(status_code=404, detail="Request not found")
    return detail


@router.post("/requests/{request_id}/approve")
def approve_parsing_request(request_id: UUID) -> dict:
    user_id = get_or_create_default_user_id()
    with db_connection() as conn:
        try:
            detail, cell_changes = approve_request(conn, user_id, request_id)
            conn.commit()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not detail:
        raise HTTPException(status_code=404, detail="Request not found")
    return {
        "request": detail,
        "cell_changes": cell_changes,
    }


@router.post("/requests/{request_id}/reject", response_model=ParsingRequestOut)
def reject_parsing_request(request_id: UUID) -> ParsingRequestOut:
    user_id = get_or_create_default_user_id()
    with db_connection() as conn:
        detail = reject_request(conn, user_id, request_id)
        conn.commit()
    if not detail:
        raise HTTPException(status_code=404, detail="Request not found or not pending")
    return detail
