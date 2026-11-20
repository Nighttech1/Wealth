from datetime import datetime, timezone

from app.adapters.universal import UniversalAdapter


def test_universal_adapter_normalizes_items() -> None:
    raw = {
        "items": [
            {
                "id": "tx-001",
                "amount": -1500.5,
                "currency": "RUB",
                "category": "Продукты",
                "occurred_at": "2025-05-13T12:00:00+00:00",
                "account_id": "acc-1",
            }
        ]
    }
    txs = UniversalAdapter().normalize(raw)
    assert len(txs) == 1
    assert txs[0].external_id == "tx-001"
    assert txs[0].amount == -1500.5
    assert txs[0].currency == "RUB"
    assert txs[0].category == "Продукты"
    assert txs[0].occurred_at == datetime(2025, 5, 13, 12, 0, tzinfo=timezone.utc)


def test_universal_adapter_skips_items_without_id() -> None:
    raw = {"items": [{"amount": 100}]}
    assert UniversalAdapter().normalize(raw) == []
