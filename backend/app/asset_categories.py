"""Категории активов (виджеты) и соответствие slug → название."""

from typing import Final

ASSET_CATEGORY_SLUGS: Final[dict[str, str]] = {
    "liquidity": "Ликвидность",
    "investments": "Инвестиции",
    "real_estate": "Недвижимость и фонды",
    "transport": "Бизнес и транспорт",
    "alternative": "Альтернативные",
}

DEFAULT_CATEGORY_COLORS: Final[dict[str, str]] = {
    "liquidity": "#22d3ee",
    "investments": "#4ade80",
    "real_estate": "#a78bfa",
    "transport": "#fbbf24",
    "alternative": "#f472b6",
}

SYSTEM_CATEGORY_SLUGS: Final[tuple[str, ...]] = tuple(ASSET_CATEGORY_SLUGS.keys())
