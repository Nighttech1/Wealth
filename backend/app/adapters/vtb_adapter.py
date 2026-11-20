import hashlib
from datetime import datetime
from typing import Any

from app.adapters.base import BaseAdapter
from app.models import TransactionModel


_RU_MONTH_PREFIXES: dict[str, int] = {
    "январ": 1,
    "феврал": 2,
    "март": 3,
    "апрел": 4,
    "май": 5,
    "июн": 6,
    "июл": 7,
    "август": 8,
    "сентябр": 9,
    "октябр": 10,
    "ноябр": 11,
    "декабр": 12,
}


def _parse_russian_period_date(text: str) -> datetime | None:
    lower = text.strip().lower()
    for prefix, month in _RU_MONTH_PREFIXES.items():
        if lower.startswith(prefix):
            year = datetime.utcnow().year
            from calendar import monthrange

            last_day = monthrange(year, month)[1]
            return datetime(year, month, last_day)
    return None


def _parse_occurred_at(value: Any) -> datetime:
    if isinstance(value, datetime):
        return value
    if isinstance(value, str):
        text = value.strip()
        for fmt in (
            "%Y-%m-%dT%H:%M:%S%z",
            "%Y-%m-%dT%H:%M:%S",
            "%Y-%m-%d %H:%M:%S",
            "%d.%m.%Y %H:%M:%S",
            "%d.%m.%Y",
            "%Y-%m-%d",
        ):
            try:
                return datetime.strptime(text.replace("Z", "+0000"), fmt)
            except ValueError:
                continue
        try:
            return datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            pass
        period_dt = _parse_russian_period_date(text)
        if period_dt:
            return period_dt
    return datetime.utcnow()


def _parse_amount(value: Any) -> float:
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        cleaned = (
            value.replace("\u00a0", "")
            .replace(" ", "")
            .replace("₽", "")
            .replace("RUB", "")
            .replace(",", ".")
        )
        try:
            return float(cleaned)
        except ValueError:
            return 0.0
    return 0.0


def _build_external_id(item: dict[str, Any], occurred_at: datetime, amount: float) -> str:
    explicit = item.get("id") or item.get("external_id")
    if explicit:
        return f"vtb-{explicit}"
    merchant = str(item.get("merchant") or item.get("description") or "")
    date_key = occurred_at.isoformat()
    digest = hashlib.sha256(f"{date_key}|{amount}|{merchant}".encode()).hexdigest()[:24]
    return f"vtb-{digest}"


class VtbAdapter(BaseAdapter):
    """Парсер JSON от Tampermonkey (ВТБ Онлайн, пассивное чтение DOM)."""

    def normalize(self, raw_data: dict[str, Any]) -> list[TransactionModel]:
        items = raw_data.get("transactions") or raw_data.get("items") or []
        out: list[TransactionModel] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            occurred_at = _parse_occurred_at(
                item.get("date")
                or item.get("occurred_at")
                or item.get("operationDate")
                or item.get("period")
            )
            amount = _parse_amount(item.get("amount"))
            raw_category = str(
                item.get("category")
                or item.get("bank_category")
                or item.get("vtb_category")
                or ""
            ).strip()
            merchant = str(item.get("merchant") or item.get("description") or "").strip()
            external_id = _build_external_id(item, occurred_at, amount)
            out.append(
                TransactionModel(
                    external_id=external_id,
                    amount=amount,
                    currency=str(item.get("currency") or "RUB"),
                    category=raw_category or None,
                    occurred_at=occurred_at,
                    account_id=str(item.get("account_id") or "") or None,
                )
            )
        return out
