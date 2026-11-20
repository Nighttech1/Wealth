"""Сопоставление календарной даты с колонкой таблицы бюджета (как web/src/utils/budgetMonth.ts)."""

from datetime import datetime

BUDGET_MONTHS: tuple[str, ...] = (
    "Февраль",
    "Март",
    "Апрель",
    "Май",
    "Июнь",
    "Июль",
    "Август",
    "Сентябрь",
    "Октябрь",
    "Ноябрь",
    "Декабрь",
    "Январь",
)

_CALENDAR_MONTH_NAMES: tuple[str, ...] = (
    "Январь",
    "Февраль",
    "Март",
    "Апрель",
    "Май",
    "Июнь",
    "Июль",
    "Август",
    "Сентябрь",
    "Октябрь",
    "Ноябрь",
    "Декабрь",
)


def date_to_budget_cell(dt: datetime) -> tuple[int, int, str] | None:
    """Возвращает (fiscal_year, month_index, month_name) или None."""
    cal_idx = dt.month - 1
    if cal_idx < 0 or cal_idx > 11:
        return None
    month_name = _CALENDAR_MONTH_NAMES[cal_idx]
    try:
        month_index = BUDGET_MONTHS.index(month_name)
    except ValueError:
        return None
    fiscal_year = dt.year - 1 if cal_idx == 0 else dt.year
    return fiscal_year, month_index, month_name
