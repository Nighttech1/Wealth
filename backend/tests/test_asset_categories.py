from app.asset_categories import ASSET_CATEGORY_SLUGS, SYSTEM_CATEGORY_SLUGS


def test_system_categories_match_frontend() -> None:
    expected = {
        "liquidity",
        "investments",
        "real_estate",
        "transport",
        "alternative",
    }
    assert set(SYSTEM_CATEGORY_SLUGS) == expected
    assert set(ASSET_CATEGORY_SLUGS.keys()) == expected


def test_category_labels_russian() -> None:
    assert ASSET_CATEGORY_SLUGS["liquidity"] == "Ликвидность"
    assert ASSET_CATEGORY_SLUGS["investments"] == "Инвестиции"
    assert "Недвижимость" in ASSET_CATEGORY_SLUGS["real_estate"]
    assert "транспорт" in ASSET_CATEGORY_SLUGS["transport"].lower()
