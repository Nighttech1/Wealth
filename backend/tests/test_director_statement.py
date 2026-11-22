import unittest
from app.director.statement import parse_statement

HEADER = "Дата операции;Статус;Сумма платежа;Валюта платежа;Описание;Номер карты\n"
ROW = '22.11.2026 09:20:10;OK;-120,50;RUB;"Кофе; завтрак";*1234\n'


class StatementTest(unittest.TestCase):
    def test_encoding_duplicates_and_declines(self):
        data = HEADER + ROW * 2 + ROW.replace("OK", "FAILED")
        tx, items, skipped = parse_statement(data.encode("cp1251"))
        self.assertEqual((len(tx), skipped, tx[0].amount), (2, 1, -120.50))
        self.assertEqual(items[0]["description"], "Кофе; завтрак")
        self.assertNotEqual(tx[0].external_id, tx[1].external_id)
        self.assertEqual(tx, parse_statement(data.encode("utf-8-sig"))[0])

    def test_invalid_input_creates_no_partial_batch(self):
        for bad in ("NaN", "Infinity", "12.345", "пусто"):
            with self.assertRaises(ValueError):
                parse_statement((HEADER + ROW + ROW.replace("-120,50", bad)).encode())
        with self.assertRaises(ValueError):
            parse_statement((HEADER + ROW.replace("RUB", "USD")).encode())
