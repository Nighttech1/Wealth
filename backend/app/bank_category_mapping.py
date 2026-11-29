"""Модель и доступ к таблице bank_category_mapping (psycopg)."""

from datetime import datetime
from uuid import UUID

from psycopg import Connection
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from app.director.sms_sources import MATCH_RULE, lock_classification
from app.bank_constants import BANK_KEY_VTB, UNMAPPED_CATEGORY
from app.budget_categories_catalog import BUDGET_CATEGORY_CATALOG, owner_budget_categories


class BankCategoryMapping(BaseModel):
    id: UUID
    user_id: UUID
    bank_key: str
    raw_bank_category: str
    internal_category_id: UUID | None = None
    internal_budget_line_id: str | None = None
    created_at: datetime | None = None


class BankCategoryMappingCreate(BaseModel):
    bank_key: str = Field(default=BANK_KEY_VTB, min_length=1)
    raw_bank_category: str = Field(min_length=1)
    internal_budget_line_id: str | None = None
    # legacy — игнорируется если задан internal_budget_line_id
    internal_category_id: UUID | None = None


class BudgetCategoryOption(BaseModel):
    id: str
    title: str
    flow: str


class MappingBatch(BaseModel):
    bank_key: str
    changes: dict[str, str | None] = Field(min_length=1)


def sms_flow(raw_category: str) -> str | None:
    if not raw_category.startswith("SMS · "):
        return None
    label = raw_category.removeprefix("SMS · ")
    if label == "Прочие поступления" or any(
        item["title"] == label and item["flow"] == "income" for item in BUDGET_CATEGORY_CATALOG
    ):
        return "income"
    return "expense"


class BankCategoryMappingItem(BaseModel):
    source_flow: str | None = None
    id: UUID
    raw_bank_category: str
    internal_budget_line_id: str | None = None
    internal_budget_line_title: str | None = None
    internal_budget_flow: str | None = None


class BankCategoryMappingsOut(BaseModel):
    bank_key: str
    bank_label: str
    mappings: list[BankCategoryMappingItem] = Field(default_factory=list)
    budget_categories: list[BudgetCategoryOption] = Field(default_factory=list)


def get_mapping(
    conn: Connection,
    user_id: UUID,
    bank_key: str,
    raw_bank_category: str,
) -> BankCategoryMapping | None:
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT id, user_id, bank_key, raw_bank_category,
                   internal_category_id, internal_budget_line_id, created_at
            FROM public.bank_category_mapping
            WHERE user_id = %s AND bank_key = %s AND raw_bank_category = %s
            """,
            (user_id, bank_key, raw_bank_category),
        )
        row = cur.fetchone()
    return BankCategoryMapping(**row) if row else None


def ensure_unmapped_row(
    conn: Connection,
    user_id: UUID,
    bank_key: str,
    raw_bank_category: str,
) -> None:
    conn.execute(
        """
        INSERT INTO public.bank_category_mapping
          (user_id, bank_key, raw_bank_category, internal_budget_line_id)
        VALUES (%s, %s, %s, NULL)
        ON CONFLICT (user_id, bank_key, raw_bank_category) DO NOTHING
        """,
        (user_id, bank_key, raw_bank_category),
    )


def resolve_category_for_raw(
    conn: Connection,
    user_id: UUID,
    bank_key: str,
    raw_bank_category: str,
    *,
    is_income: bool = False,
) -> str:
    raw = (raw_bank_category or "").strip()
    if not raw:
        return UNMAPPED_CATEGORY

    mapping = get_mapping(conn, user_id, bank_key, raw)
    if mapping is None:
        ensure_unmapped_row(conn, user_id, bank_key, raw)
        return UNMAPPED_CATEGORY

    line_id = mapping.internal_budget_line_id
    if not line_id:
        return UNMAPPED_CATEGORY

    entry = owner_budget_categories(conn, user_id).get(line_id)
    return entry["title"] if entry else UNMAPPED_CATEGORY


def list_mappings_for_bank(
    conn: Connection,
    user_id: UUID,
    bank_key: str,
    catalog: dict[str, dict[str, str]],
) -> list[BankCategoryMappingItem]:
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT id, raw_bank_category, internal_budget_line_id
            FROM public.bank_category_mapping
            WHERE user_id = %s AND bank_key = %s
            ORDER BY raw_bank_category
            """,
            (user_id, bank_key),
        )
        rows = cur.fetchall()

    out: list[BankCategoryMappingItem] = []
    for row in rows:
        line_id = row.get("internal_budget_line_id")
        cat = catalog.get(line_id) if line_id else None
        out.append(
            BankCategoryMappingItem(
                id=row["id"],
                raw_bank_category=row["raw_bank_category"],
                source_flow=sms_flow(row["raw_bank_category"]),
                internal_budget_line_id=line_id,
                internal_budget_line_title=cat["title"] if cat else None,
                internal_budget_flow=cat["flow"] if cat else None,
            )
        )
    return out


def upsert_mapping(
    conn: Connection,
    user_id: UUID,
    bank_key: str,
    raw_bank_category: str,
    internal_budget_line_id: str | None,
) -> BankCategoryMapping:
    raw_bank_category = raw_bank_category.strip()
    if not raw_bank_category:
        raise ValueError("Пустая категория банка")
    flow = sms_flow(raw_bank_category)
    if flow:
        lock_classification(conn, user_id)
    if internal_budget_line_id is not None:
        target = owner_budget_categories(conn, user_id).get(internal_budget_line_id)
        if target is None:
            raise ValueError("internal_budget_line_id not found in budget catalog")
        if flow and target["flow"] != flow:
            raise ValueError("Выбери статью с тем же направлением операции")

    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            INSERT INTO public.bank_category_mapping
              (user_id, bank_key, raw_bank_category, internal_budget_line_id, internal_category_id)
            VALUES (%s, %s, %s, %s, NULL)
            ON CONFLICT (user_id, bank_key, raw_bank_category)
            DO UPDATE SET
              internal_budget_line_id = EXCLUDED.internal_budget_line_id,
              internal_category_id = NULL
            RETURNING id, user_id, bank_key, raw_bank_category,
                      internal_category_id, internal_budget_line_id, created_at
            """,
            (user_id, bank_key, raw_bank_category.strip(), internal_budget_line_id),
        )
        row = cur.fetchone()
    if flow:
        conn.execute(f"""UPDATE sms_events e SET budget_line_id=%s
            WHERE user_id=%s AND bank=%s AND parser_key=%s AND NOT category_locked
            AND NOT parser_own_transfer AND NOT EXISTS (SELECT 1 FROM sms_counterparty_rules r WHERE {MATCH_RULE})""",
            (internal_budget_line_id, user_id, bank_key, raw_bank_category))
    if not row:
        raise RuntimeError("bank_category_mapping upsert failed")
    return BankCategoryMapping(**row)

