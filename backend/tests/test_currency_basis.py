from datetime import date
from decimal import Decimal

from app.director.currency_basis import cash_costs
from app.director import tinvest


def test_cash_basis_tracks_consideration_dates_and_partial_sale():
    first, second, sell = (date(2026, month, 1) for month in (1, 2, 3))
    rates = {first: {"EUR": 80, "RUB": 1}, second: {"EUR": 125, "RUB": 1}}
    rows = [
        (first, Decimal("-8000"), "rub", "USD", Decimal("100")),
        (second, Decimal("-5000"), "rub", "USD", Decimal("50")),
        (sell, Decimal("3300"), "rub", "USD", Decimal("-30")),
    ]
    usd = {"kind": "available_cash", "instrument": "USD", "quantity": "115", "grossQuantity": "120"}
    cash_costs([usd], rows, rates.__getitem__)
    costs = usd["cashUnitCosts"]
    assert Decimal(costs["RUB"]) * 120 == Decimal("10400")
    assert Decimal(costs["EUR"]) * 120 == Decimal("112")  # 80% of (8000/80 + 5000/125)
    assert Decimal(costs["RUB"]) * 115 == Decimal(13000) / 150 * 115


def test_unknown_transfers_remain_unknown_until_balance_reaches_zero():
    day = date(2026, 1, 1)
    usd = {"kind": "available_cash", "instrument": "USD", "quantity": "100"}
    rows = [(day, Decimal("20"), "usd", None, None),
            (day, Decimal("-8000"), "rub", "USD", Decimal("100"))]
    unknown = dict(usd, quantity="120")
    cash_costs([unknown], rows, lambda _: {})
    assert "cashUnitCosts" not in unknown
    rows.extend([(day, Decimal("-120"), "usd", None, None), (day, Decimal("-9200"), "rub", "USD", Decimal("100"))])
    cash_costs([usd], rows, lambda _: {})
    assert usd["cashUnitCosts"] == {"RUB": "92"}
    differing = dict(usd, quantity="99")
    differing.pop("cashUnitCosts")
    cash_costs([differing], rows, lambda _: {})
    assert "cashUnitCosts" not in differing


def test_broker_fx_side_uses_executed_units_and_tolerates_missing_instrument(monkeypatch):
    def unavailable(*_):
        raise tinvest.BrokerError()
    monkeypatch.setattr(tinvest, "call", unavailable)
    op = {"type":"OPERATION_TYPE_SELL", "instrumentType":"currency", "instrumentUid":"uid",
          "quantity":"60", "quantityDone":"50"}
    assert tinvest.fx_leg(None, op, {}) == ("?", Decimal("-50"))
    assert tinvest.fx_leg(None, op, {"uid":{"denomination":"usd"}}) == ("USD", Decimal("-50"))
    assert tinvest.fx_leg(None, {**op, "instrumentType":"share"}, {}) == (None, None)
