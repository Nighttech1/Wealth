from datetime import datetime
from typing import Any

from app.adapters.base import BaseAdapter
from app.models import TransactionModel


class UniversalAdapter(BaseAdapter):
    """Универсальный формат (этап 2). Банковские адаптеры — этап 6."""

    def normalize(self, raw_data: dict[str, Any]) -> list[TransactionModel]:
        items = raw_data.get("items") or raw_data.get("operations") or []
        out: list[TransactionModel] = []
        for item in items:
            ext_id = str(item.get("id") or item.get("external_id") or "")
            if not ext_id:
                continue
            amount = item.get("amount")
            if isinstance(amount, dict):
                amount = amount.get("value", 0)
            occurred = item.get("occurred_at") or item.get("operationTime") or item.get("date")
            if isinstance(occurred, str):
                occurred_at = datetime.fromisoformat(occurred.replace("Z", "+00:00"))
            elif isinstance(occurred, datetime):
                occurred_at = occurred
            else:
                occurred_at = datetime.utcnow()
            category = item.get("category")
            if isinstance(category, dict):
                category = category.get("name")
            currency = item.get("currency", "RUB")
            if isinstance(currency, dict):
                currency = currency.get("name", "RUB")
            out.append(
                TransactionModel(
                    external_id=ext_id,
                    amount=float(amount or 0),
                    currency=str(currency),
                    category=str(category) if category else None,
                    occurred_at=occurred_at,
                    account_id=str(item.get("account_id") or item.get("account") or "") or None,
                )
            )
        return out
