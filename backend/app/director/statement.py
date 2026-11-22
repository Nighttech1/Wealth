"""T-Bank card operations CSV, with account-currency amounts."""
import csv
import hashlib
import io
import json
from collections import Counter
from datetime import datetime
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

from app.models import TransactionModel

MOSCOW = ZoneInfo("Europe/Moscow")


def parse_statement(data: bytes):
    if len(data) > 2_000_000:
        raise ValueError("Максимальный размер файла 2 МБ")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp1251")
    rows = csv.DictReader(io.StringIO(text), delimiter=";")
    required = {"Дата операции", "Статус", "Сумма платежа", "Валюта платежа", "Описание", "Номер карты"}
    if not required.issubset(rows.fieldnames or []):
        raise ValueError("Не найдены заголовки CSV истории операций Т-Банка")
    transactions, items = [], []
    occurrences = Counter()
    skipped = 0
    for number, row in enumerate(rows, 2):
        if number > 5002:
            raise ValueError("Разбейте выписку на части до 5000 строк")
        if row["Статус"].strip().upper() != "OK":
            skipped += 1
            continue
        try:
            when = datetime.strptime(row["Дата операции"], "%d.%m.%Y %H:%M:%S").replace(tzinfo=MOSCOW)
            amount = Decimal("".join(row["Сумма платежа"].split()).replace(",", "."))
            if not amount.is_finite() or abs(amount) >= 10**15 or amount != amount.quantize(Decimal(".01")):
                raise ValueError
            currency = row["Валюта платежа"].strip().upper()
            if currency not in {"RUB", "RUR"}:
                raise ValueError("Импорт бюджета поддерживает рублёвый счёт")
        except (ValueError, InvalidOperation, AttributeError) as exc:
            raise ValueError(f"Строка {number}: проверьте дату, сумму и рублёвую валюту платежа") from exc
        description = row["Описание"].strip()
        key = json.dumps([when.isoformat(), format(amount, ".2f"), row["Номер карты"].strip(), description])
        occurrences[key] += 1
        uid = "tbank-" + hashlib.sha256(f"{key}|{occurrences[key]}".encode()).hexdigest()
        transactions.append(TransactionModel(external_id=uid, amount=amount, currency="RUB",
                                             occurred_at=when, category=row.get("Категория")))
        items.append({"id": uid, "description": description})
    if not transactions:
        raise ValueError("В файле нет исполненных рублёвых операций")
    return transactions, items, skipped
