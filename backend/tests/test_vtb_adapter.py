from datetime import datetime

from app.adapters.vtb_adapter import VtbAdapter, _parse_amount, _parse_occurred_at


def test_parse_amount_russian_format() -> None:
    assert _parse_amount("-1 500,50") == -1500.50
    assert _parse_amount("₽100") == 100.0


def test_parse_occurred_at_dot_format() -> None:
    dt = _parse_occurred_at("12.06.2025 14:30:00")
    assert dt.year == 2025 and dt.month == 6 and dt.day == 12


def test_vtb_adapter_empty_transactions() -> None:
    assert VtbAdapter().normalize({"transactions": []}) == []


def test_vtb_adapter_analytics_category_summary() -> None:
    txs = VtbAdapter().normalize(
        {
            "transactions": [
                {
                    "id": "analytics-Май-Кафе_и_рестораны",
                    "date": "2025-05-31",
                    "amount": "-19 966 ₽",
                    "category": "Кафе и рестораны",
                    "merchant": "40 операций за Май",
                    "period": "Май",
                    "operation_count": 40,
                    "source_page": "analytics",
                }
            ]
        }
    )
    assert len(txs) == 1
    assert txs[0].amount == -19966.0
    assert txs[0].category == "Кафе и рестораны"
    assert txs[0].occurred_at.month == 5


def test_parse_russian_period_may() -> None:
    dt = _parse_occurred_at("Май")
    assert dt.month == 5
    assert dt.day == 31


def test_vtb_adapter_iso_date() -> None:
    txs = VtbAdapter().normalize(
        {
            "transactions": [
                {
                    "date": "2025-06-12T10:00:00+00:00",
                    "amount": 500,
                    "category": "Зарплата",
                    "id": "abc123",
                }
            ]
        }
    )
    assert len(txs) == 1
    assert txs[0].external_id == "vtb-abc123"
    assert isinstance(txs[0].occurred_at, datetime)
