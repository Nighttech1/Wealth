"""Модели и доступ к заявкам парсинга."""

from datetime import datetime
from typing import Any
from uuid import UUID

from psycopg import Connection
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from app.director.sms_sources import lock_classification
from app.bank_constants import BANK_KEY_VTB
from app.bank_category_mapping import ensure_unmapped_row, get_mapping
from app.budget_categories_catalog import owner_budget_categories
from app.budget_month import date_to_budget_cell
from app.models import TransactionModel
from app.services.bank_parser_settings import get_bank_parser_enabled


class ParsingRequestSummary(BaseModel):
    total: int = 0
    new_count: int = 0
    duplicate_count: int = 0
    skipped_count: int = 0


class ParsingRequestItemOut(BaseModel):
    id: UUID
    external_id: str | None = None
    occurred_at: datetime
    amount: float
    currency: str
    raw_category: str | None = None
    mapped_category: str | None = None
    mapped_budget_line_id: str | None = None
    budget_fiscal_year: int | None = None
    budget_month_index: int | None = None
    budget_month_name: str | None = None
    merchant: str | None = None
    description: str | None = None
    item_status: str


class BudgetCellChangeOut(BaseModel):
    budget_line_id: str
    budget_line_label: str
    fiscal_year: int
    month_index: int
    month_name: str
    delta: float
    item_count: int


class ParsingRequestOut(BaseModel):
    id: UUID
    source: str
    title: str
    status: str
    summary: ParsingRequestSummary
    created_at: datetime
    decided_at: datetime | None = None
    items: list[ParsingRequestItemOut] = Field(default_factory=list)
    cell_changes: list[BudgetCellChangeOut] = Field(default_factory=list)


class ParsingRequestListItem(BaseModel):
    id: UUID
    source: str
    title: str
    status: str
    summary: ParsingRequestSummary
    created_at: datetime
    decided_at: datetime | None = None


class ParsingRequestsListOut(BaseModel):
    requests: list[ParsingRequestListItem] = Field(default_factory=list)


def _default_budget_line_id(amount: float) -> str:
    return "inc-unmapped" if amount > 0 else "exp-unmapped"


def _resolve_line_id(
    conn: Connection,
    user_id: UUID,
    bank_key: str,
    raw_category: str,
    amount: float,
    catalog: dict[str, dict[str, str]],
) -> tuple[str | None, str]:
    raw = (raw_category or "").strip()
    if raw:
        mapping = get_mapping(conn, user_id, bank_key, raw)
        if mapping and mapping.internal_budget_line_id:
            entry = catalog.get(mapping.internal_budget_line_id)
            if entry and (entry["flow"] == "income") == (amount > 0):
                return entry["id"], entry["title"]
        if not mapping:
            ensure_unmapped_row(conn, user_id, bank_key, raw)

    line_id = _default_budget_line_id(amount)
    return line_id, catalog[line_id]["title"]


def _budget_delta(amount: float) -> float:
    return abs(float(amount))


def _external_exists(conn: Connection, user_id: UUID, external_id: str) -> bool:
    row = conn.execute(
        """
        SELECT 1 FROM public.transactions
        WHERE user_id = %s AND external_id = %s
        """,
        (user_id, external_id),
    ).fetchone()
    return row is not None


def _build_cell_changes(items: list[dict[str, Any]]) -> list[BudgetCellChangeOut]:
    buckets: dict[tuple[str, int, int], dict[str, Any]] = {}
    for item in items:
        if item["item_status"] != "new":
            continue
        line_id = item.get("mapped_budget_line_id")
        fy = item.get("budget_fiscal_year")
        mi = item.get("budget_month_index")
        if not line_id or fy is None or mi is None:
            continue
        key = (line_id, fy, mi)
        bucket = buckets.setdefault(
            key,
            {
                "delta": 0.0,
                "count": 0,
                "month_name": item.get("budget_month_name") or "",
                "title": item.get("mapped_category") or line_id,
            },
        )
        bucket["delta"] += _budget_delta(float(item["amount"]))
        bucket["count"] += 1

    out: list[BudgetCellChangeOut] = []
    for (line_id, fy, mi), data in sorted(buckets.items(), key=lambda x: (x[0][1], x[0][2], x[0][0])):
        out.append(
            BudgetCellChangeOut(
                budget_line_id=line_id,
                budget_line_label=data["title"],
                fiscal_year=fy,
                month_index=mi,
                month_name=data["month_name"],
                delta=round(data["delta"], 2),
                item_count=data["count"],
            )
        )
    return out


def create_request_from_transactions(
    conn: Connection,
    user_id: UUID,
    *,
    source: str,
    title: str,
    raw_lake_id: UUID | None,
    bank_key: str,
    transactions: list[TransactionModel],
    raw_items: list[dict],
) -> UUID:
    lock_classification(conn, user_id)
    counts = {"total": 0, "new": 0, "duplicate": 0, "skipped": 0}
    request_row = conn.execute(
        """
        INSERT INTO public.parsing_requests (user_id, source, title, raw_lake_id, summary)
        VALUES (%s, %s, %s, %s, '{}'::jsonb)
        RETURNING id
        """,
        (user_id, source, title, raw_lake_id),
    ).fetchone()
    if not request_row:
        raise RuntimeError("parsing_requests insert failed")
    request_id = request_row[0]

    raw_by_id = {str(r.get("id") or ""): r for r in raw_items if isinstance(r, dict)}
    catalog = owner_budget_categories(conn, user_id)

    for tx in transactions:
        counts["total"] += 1
        raw_item = raw_by_id.get(tx.external_id.replace("vtb-", "", 1), {})
        merchant = str(raw_item.get("merchant") or raw_item.get("description") or "").strip()
        line_id, mapped_title = _resolve_line_id(
            conn, user_id, bank_key, tx.category or "", tx.amount, catalog
        )

        cell = date_to_budget_cell(tx.occurred_at)
        fiscal_year = cell[0] if cell else None
        month_index = cell[1] if cell else None
        month_name = cell[2] if cell else None

        if _external_exists(conn, user_id, tx.external_id):
            item_status = "duplicate"
            counts["duplicate"] += 1
        else:
            item_status = "new"
            counts["new"] += 1

        conn.execute(
            """
            INSERT INTO public.parsing_request_items (
              request_id, external_id, occurred_at, amount, currency,
              raw_category, mapped_category, mapped_budget_line_id,
              budget_fiscal_year, budget_month_index, budget_month_name,
              merchant, description, item_status
            ) VALUES (
              %s, %s, %s, %s, %s,
              %s, %s, %s,
              %s, %s, %s,
              %s, %s, %s
            )
            """,
            (
                request_id,
                tx.external_id,
                tx.occurred_at,
                tx.amount,
                tx.currency,
                tx.category,
                mapped_title,
                line_id,
                fiscal_year,
                month_index,
                month_name,
                merchant or None,
                merchant or None,
                item_status,
            ),
        )

    summary = {
        "total": counts["total"],
        "new_count": counts["new"],
        "duplicate_count": counts["duplicate"],
        "skipped_count": counts["skipped"],
    }
    conn.execute(
        "UPDATE public.parsing_requests SET summary = %s::jsonb WHERE id = %s",
        (__import__("json").dumps(summary), request_id),
    )
    return request_id


def backfill_latest_vtb_request(conn: Connection, user_id: UUID) -> UUID | None:
    """Создаёт заявку из последнего raw_data_lake ВТБ, если заявок ещё нет."""
    if not get_bank_parser_enabled(conn, user_id):
        return None
    count = conn.execute(
        "SELECT COUNT(*) FROM public.parsing_requests WHERE user_id = %s",
        (user_id,),
    ).fetchone()
    if count and count[0] > 0:
        return None

    row = conn.execute(
        """
        SELECT id, payload
        FROM public.raw_data_lake
        WHERE user_id = %s AND source = %s
        ORDER BY ingested_at DESC
        LIMIT 1
        """,
        (user_id, BANK_KEY_VTB),
    ).fetchone()
    if not row:
        return None

    from app.adapters.vtb_adapter import VtbAdapter

    payload = row[1] if isinstance(row[1], dict) else __import__("json").loads(row[1])
    txs = payload.get("transactions") or []
    if not txs:
        return None

    adapter = VtbAdapter()
    normalized = adapter.normalize({"transactions": txs})
    return create_request_from_transactions(
        conn,
        user_id,
        source=BANK_KEY_VTB,
        title="втб онлайн 12.06.26 19-00",
        raw_lake_id=row[0],
        bank_key=BANK_KEY_VTB,
        transactions=normalized,
        raw_items=txs,
    )


def list_requests(conn: Connection, user_id: UUID) -> list[ParsingRequestListItem]:
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT id, source, title, status, summary, created_at, decided_at
            FROM public.parsing_requests
            WHERE user_id = %s
            ORDER BY created_at DESC
            """,
            (user_id,),
        )
        rows = cur.fetchall()
    out: list[ParsingRequestListItem] = []
    for row in rows:
        summary_raw = row.get("summary") or {}
        out.append(
            ParsingRequestListItem(
                id=row["id"],
                source=row["source"],
                title=row["title"],
                status=row["status"],
                summary=ParsingRequestSummary(**summary_raw),
                created_at=row["created_at"],
                decided_at=row.get("decided_at"),
            )
        )
    return out


def get_request_detail(
    conn: Connection, user_id: UUID, request_id: UUID
) -> ParsingRequestOut | None:
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT id, source, title, status, summary, created_at, decided_at
            FROM public.parsing_requests
            WHERE user_id = %s AND id = %s
            """,
            (user_id, request_id),
        )
        req = cur.fetchone()
        if not req:
            return None
        cur.execute(
            """
            SELECT id, external_id, occurred_at, amount, currency,
                   raw_category, mapped_category, mapped_budget_line_id,
                   budget_fiscal_year, budget_month_index, budget_month_name,
                   merchant, description, item_status
            FROM public.parsing_request_items
            WHERE request_id = %s
            ORDER BY occurred_at DESC, merchant
            """,
            (request_id,),
        )
        items = cur.fetchall()

    catalog = owner_budget_categories(conn, user_id)
    for item in items:
        entry = catalog.get(item["mapped_budget_line_id"])
        if entry:
            item["mapped_category"] = entry["title"]
    cell_changes = _build_cell_changes(items)
    summary_raw = req.get("summary") or {}
    return ParsingRequestOut(
        id=req["id"],
        source=req["source"],
        title=req["title"],
        status=req["status"],
        summary=ParsingRequestSummary(**summary_raw),
        created_at=req["created_at"],
        decided_at=req.get("decided_at"),
        items=[ParsingRequestItemOut(**item) for item in items],
        cell_changes=cell_changes,
    )


def approve_request(
    conn: Connection, user_id: UUID, request_id: UUID
) -> tuple[ParsingRequestOut | None, list[BudgetCellChangeOut]]:
    lock_classification(conn, user_id)
    conn.execute("SELECT id FROM public.parsing_requests WHERE user_id=%s AND id=%s FOR UPDATE",
                 (user_id, request_id))
    detail = get_request_detail(conn, user_id, request_id)
    if not detail:
        return None, []
    if detail.status != "pending":
        raise ValueError("request is not pending")

    inserted_items = []
    for item in detail.items:
        if item.item_status != "new" or not item.external_id:
            continue
        cur = conn.execute(
            """
            INSERT INTO public.transactions
              (user_id, external_id, amount, currency, category, occurred_at)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (user_id, external_id) DO NOTHING
            """,
            (
                user_id,
                item.external_id,
                item.amount,
                item.currency,
                item.mapped_category,
                item.occurred_at,
            ),
        )
        if cur.rowcount and cur.rowcount > 0:
            inserted_items.append(item.model_dump())

    conn.execute(
        """
        UPDATE public.parsing_requests
        SET status = 'approved', decided_at = now(),
            summary = summary || %s::jsonb
        WHERE id = %s AND user_id = %s
        """,
        (
            __import__("json").dumps({"inserted_on_approve": len(inserted_items)}),
            request_id,
            user_id,
        ),
    )
    updated = get_request_detail(conn, user_id, request_id)
    return updated, _build_cell_changes(inserted_items)


def reject_request(conn: Connection, user_id: UUID, request_id: UUID) -> ParsingRequestOut | None:
    row = conn.execute(
        """
        UPDATE public.parsing_requests
        SET status = 'rejected', decided_at = now()
        WHERE user_id = %s AND id = %s AND status = 'pending'
        RETURNING id
        """,
        (user_id, request_id),
    ).fetchone()
    if not row:
        return None
    return get_request_detail(conn, user_id, request_id)
