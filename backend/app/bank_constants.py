"""Константы банковской интеграции (этап 6)."""

from typing import Final

BANK_KEY_VTB: Final[str] = "vtb"
UNMAPPED_CATEGORY: Final[str] = "Неразмеченное"

SUPPORTED_BANKS: Final[dict[str, str]] = {
    BANK_KEY_VTB: "ВТБ Онлайн",
    "tbank": "Т-Банк",
}
