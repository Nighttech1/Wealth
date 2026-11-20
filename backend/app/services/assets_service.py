import re
from uuid import UUID

from psycopg.rows import dict_row

from app.api_models import (
    AssetCategoryCreate,
    AssetCategoryOut,
    AssetCreate,
    AssetKindSummary,
    AssetOut,
    AssetsSummaryOut,
    PortfolioOut,
)
from app.asset_categories import (
    ASSET_CATEGORY_SLUGS,
    DEFAULT_CATEGORY_COLORS,
    SYSTEM_CATEGORY_SLUGS,
)
from app.db import db_connection

_KIND_LABELS = {
    "real_estate": "Недвижимость",
    "securities": "Ценные бумаги",
    "vehicle": "Транспорт",
    "other": "Прочее",
    "asset": "Актив",
}


def _asset_value(meta: dict) -> float:
    for key in ("value", "estimated_value", "amount", "balance"):
        raw = meta.get(key)
        if raw is not None:
            try:
                return float(raw)
            except (TypeError, ValueError):
                continue
    return 0.0


def _row_to_asset_out(row: dict) -> AssetOut:
    meta = row.get("meta") or {}
    val = _asset_value(meta)
    if val == 0 and row.get("value") is not None:
        try:
            val = float(row["value"])
        except (TypeError, ValueError):
            pass
    return AssetOut(
        id=row["id"],
        kind=row.get("kind") or "asset",
        name=row["name"],
        category_slug=row.get("category_slug"),
        description=row.get("description"),
        meta=meta,
        created_at=row["created_at"],
        value=val,
    )


def _slugify(title: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "_", title.lower().strip())[:40] or "category"
    return base.strip("_")


def ensure_system_categories(user_id: UUID) -> None:
    with db_connection() as conn:
        with conn.cursor() as cur:
            for i, slug in enumerate(SYSTEM_CATEGORY_SLUGS):
                cur.execute(
                    """
                    INSERT INTO public.asset_categories (user_id, slug, title, color, sort_order, is_system)
                    VALUES (%s, %s, %s, %s, %s, true)
                    ON CONFLICT (user_id, slug) DO NOTHING
                    """,
                    (
                        user_id,
                        slug,
                        ASSET_CATEGORY_SLUGS[slug],
                        DEFAULT_CATEGORY_COLORS.get(slug, "#22d3ee"),
                        i,
                    ),
                )
        conn.commit()


def list_assets_for_user(user_id: UUID) -> list[AssetOut]:
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT id, kind, name, category_slug, description, meta, created_at
                FROM public.assets
                WHERE user_id = %s
                ORDER BY created_at DESC
                """,
                (user_id,),
            )
            rows = cur.fetchall()
    return [_row_to_asset_out(r) for r in rows]


def build_assets_summary(user_id: UUID) -> AssetsSummaryOut:
    items = list_assets_for_user(user_id)
    by_kind: dict[str, AssetKindSummary] = {}
    total_value = 0.0
    for asset in items:
        val = asset.value
        total_value += val
        cat = asset.category_slug or asset.kind
        if cat not in by_kind:
            by_kind[cat] = AssetKindSummary(
                kind=cat,
                label=ASSET_CATEGORY_SLUGS.get(cat, _KIND_LABELS.get(cat, cat)),
                count=0,
                total_value=0.0,
            )
        entry = by_kind[cat]
        by_kind[cat] = entry.model_copy(
            update={
                "count": entry.count + 1,
                "total_value": entry.total_value + val,
            }
        )
    return AssetsSummaryOut(
        total_assets=len(items),
        total_value=total_value,
        currency="RUB",
        by_kind=sorted(by_kind.values(), key=lambda x: -x.total_value),
        items=items,
    )


def build_portfolio(user_id: UUID) -> PortfolioOut:
    ensure_system_categories(user_id)
    items = list_assets_for_user(user_id)
    categories_map: dict[str, AssetCategoryOut] = {}

    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT slug, title, color, sort_order
                FROM public.asset_categories
                WHERE user_id = %s
                ORDER BY sort_order, title
                """,
                (user_id,),
            )
            cat_rows = cur.fetchall()

    for row in cat_rows:
        slug = row["slug"]
        categories_map[slug] = AssetCategoryOut(
            slug=slug,
            title=row["title"],
            color=row["color"],
            total_value=0.0,
            sort_order=row["sort_order"],
            assets=[],
        )

    for slug in SYSTEM_CATEGORY_SLUGS:
        if slug not in categories_map:
            categories_map[slug] = AssetCategoryOut(
                slug=slug,
                title=ASSET_CATEGORY_SLUGS[slug],
                color=DEFAULT_CATEGORY_COLORS.get(slug, "#22d3ee"),
                total_value=0.0,
                sort_order=SYSTEM_CATEGORY_SLUGS.index(slug),
                assets=[],
            )

    uncategorized_slug = "alternative"
    for asset in items:
        slug = asset.category_slug or uncategorized_slug
        if slug not in categories_map:
            categories_map[slug] = AssetCategoryOut(
                slug=slug,
                title=ASSET_CATEGORY_SLUGS.get(slug, slug),
                color=DEFAULT_CATEGORY_COLORS.get(slug, "#64748b"),
                total_value=0.0,
                sort_order=99,
                assets=[],
            )
        cat = categories_map[slug]
        cat.assets.append(asset)
        categories_map[slug] = cat.model_copy(
            update={"total_value": cat.total_value + asset.value}
        )

    categories = sorted(categories_map.values(), key=lambda c: (c.sort_order, c.title))
    net_worth = sum(c.total_value for c in categories)

    return PortfolioOut(
        net_worth=net_worth,
        currency="RUB",
        categories=categories,
    )


def create_category(user_id: UUID, body: AssetCategoryCreate) -> AssetCategoryOut:
    slug = body.slug or _slugify(body.title)
    ensure_system_categories(user_id)
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                INSERT INTO public.asset_categories (user_id, slug, title, color, sort_order, is_system)
                VALUES (%s, %s, %s, %s,
                  (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM public.asset_categories WHERE user_id = %s),
                  false)
                ON CONFLICT (user_id, slug) DO UPDATE SET title = EXCLUDED.title, color = EXCLUDED.color
                RETURNING slug, title, color, sort_order
                """,
                (user_id, slug, body.title, body.color, user_id),
            )
            row = cur.fetchone()
        conn.commit()
    return AssetCategoryOut(
        slug=row["slug"],
        title=row["title"],
        color=row["color"],
        total_value=0.0,
        sort_order=row["sort_order"],
        assets=[],
    )


def create_asset(user_id: UUID, body: AssetCreate) -> AssetOut:
    if body.category_slug not in ASSET_CATEGORY_SLUGS and body.category_slug:
        ensure_system_categories(user_id)
    meta = {**body.meta, "value": body.value}
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                INSERT INTO public.assets (user_id, kind, name, category_slug, description, meta)
                VALUES (%s, %s, %s, %s, %s, %s::jsonb)
                RETURNING id, kind, name, category_slug, description, meta, created_at
                """,
                (
                    user_id,
                    body.kind,
                    body.name,
                    body.category_slug,
                    body.description,
                    meta,
                ),
            )
            row = cur.fetchone()
        conn.commit()
    return _row_to_asset_out(row)
