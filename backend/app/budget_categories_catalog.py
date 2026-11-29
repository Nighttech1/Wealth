"""Каталог строк бюджета (доходы / расходы) — для маппинга банковских категорий."""

from typing import Final, Literal

BudgetFlow = Literal["income", "expense"]

# id совпадает с BudgetTableRow.id в web/src/data/budget2025.ts (kind=line + ключевые group)
BUDGET_CATEGORY_CATALOG: Final[list[dict[str, str]]] = [
    # Доходы
    {"id": "income-gip", "title": "Основная работа ГИП", "flow": "income"},
    {"id": "income-hvac", "title": "Проектные подработки ОВиК", "flow": "income"},
    {"id": "income-extra", "title": "Дополнительные подработки", "flow": "income"},
    {"id": "income-iis", "title": "ИИС (доход)", "flow": "income"},
    {"id": "income-bonds", "title": "Портфель облигаций (доход)", "flow": "income"},
    {"id": "income-crowd", "title": "Краутлендинг (доход)", "flow": "income"},
    {"id": "income-reit", "title": "Реиты (доход)", "flow": "income"},
    {"id": "income-flat", "title": "Квартира (доход)", "flow": "income"},
    {"id": "income-other", "title": "Прочие зачисления", "flow": "income"},
    # Расходы — продукты
    {"id": "food", "title": "Хавчик", "flow": "expense"},
    {"id": "restaurants", "title": "По ресторанам", "flow": "expense"},
    # Движ / развлечения
    {"id": "anticafe", "title": "Антикафе", "flow": "expense"},
    {"id": "dance", "title": "Танцы", "flow": "expense"},
    {"id": "meetings", "title": "Встречи", "flow": "expense"},
    # Здоровье / beauty
    {"id": "doctors", "title": "Врачи", "flow": "expense"},
    {"id": "medicine", "title": "Лекарства", "flow": "expense"},
    {"id": "gym", "title": "Зал", "flow": "expense"},
    {"id": "pool", "title": "Бассейн", "flow": "expense"},
    {"id": "clothes", "title": "Одежда", "flow": "expense"},
    {"id": "perfume", "title": "Парфюм", "flow": "expense"},
    {"id": "care", "title": "Уход", "flow": "expense"},
    # Сервисы
    {"id": "tele2", "title": "Теле2", "flow": "expense"},
    {"id": "transport", "title": "Транспорт", "flow": "expense"},
    {"id": "tobacco", "title": "Табак", "flow": "expense"},
    {"id": "services-other", "title": "Платные сервисы (прочее)", "flow": "expense"},
    {"id": "exp-unmapped", "title": "Неразмеченный расход", "flow": "expense"},
    {"id": "inc-unmapped", "title": "Неразмеченный доход", "flow": "income"},
]

_CATALOG_BY_ID: Final[dict[str, dict[str, str]]] = {c["id"]: c for c in BUDGET_CATEGORY_CATALOG}


def get_catalog_entry(line_id: str) -> dict[str, str] | None:
    return _CATALOG_BY_ID.get(line_id)


def get_budget_category_title(line_id: str | None) -> str | None:
    if not line_id:
        return None
    row = _CATALOG_BY_ID.get(line_id)
    return row["title"] if row else None


def is_valid_budget_line_id(line_id: str) -> bool:
    return line_id in _CATALOG_BY_ID


def list_budget_categories() -> list[dict[str, str]]:
    return list(BUDGET_CATEGORY_CATALOG)


def owner_budget_categories(conn, owner) -> dict[str, dict[str, str]]:
    catalog = dict(_CATALOG_BY_ID)
    rows = conn.execute(
        """SELECT line_id, title, flow, parent_id FROM public.owner_budget_categories
           WHERE user_id = %s ORDER BY title, line_id""", (owner,),
    ).fetchall()
    for line_id, title, flow, parent_id in rows:
        catalog[line_id] = {"id": line_id, "title": title, "flow": flow}
        if parent_id:
            catalog[line_id]["parent_id"] = parent_id
    for (deleted,) in conn.execute("SELECT line_id FROM deleted_budget_categories WHERE user_id=%s", (owner,)):
        catalog.pop(deleted, None)
    return catalog
