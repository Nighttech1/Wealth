from datetime import datetime, timezone


from app.director import tinvest as bank


def test_annual_dividends_are_per_share_and_shared_across_accounts(monkeypatch):
    end = datetime(2026, 11, 28, 12, tzinfo=timezone.utc)
    def dividend(day, amount, kind="Regular Cash"):
        return {"recordDate": day + "T00:00:00Z", "paymentDate": day + "T00:00:00Z",
                "dividendType": kind,
                "dividendNet": {"units": amount, "currency": "rub"}}

    calls = []
    def calendar(api, method, request):
        calls.append((method, request["instrumentId"]))
        return {"dividends": [
            dividend("2025-11-28", "1000"), dividend("2025-12-12", "40"),
            dividend("2026-07-10", "60"), dividend("2026-08-11", "20", "Cancelled"),
            dividend("2026-10-01", "500", "Return of Capital"), dividend("2026-12-01", "30"),
        ]}

    monkeypatch.setattr(bank, "call", calendar)
    cache, attempted = {}, set()
    for quantity in ("5", "10"):
        positions = [{"uid": "share", "kind": "share", "quantity": quantity}]
        bank.add_annual_payouts(None, positions, cache, attempted, end)
        assert positions[0]["annualPayouts"] == {
            "asOf": "2026-11-28", "amounts": {"RUB": "100"},
            "calendarYear": {"complete": True, "payments": [{"day": "2026-12-01", "amounts": {"RUB": "30"}}]},
        }
    assert calls == [("InstrumentsService/GetDividends", "share")]


def test_coupon_calendar_and_missing_rates(monkeypatch):
    end = datetime(2026, 11, 28, 12, tzinfo=timezone.utc)
    position = {"figi": "bond", "kind": "bond"}
    def unavailable(*args):
        raise bank.BrokerError()
    monkeypatch.setattr(bank, "call", unavailable)
    stale = {"asOf": "2026-11-15", "amounts": {"RUB": "33"}}
    bank.add_annual_payouts(None, [position], {"bond": stale}, set(), end)
    assert "annualPayouts" not in position
    stale["asOf"] = "2026-11-26"
    bank.add_annual_payouts(None, [position], {"bond": stale}, set(), end)
    assert position["annualPayouts"] == stale
    def coupons(api, method, request):
        assert method.endswith("GetBondCoupons") and request["instrumentId"] == "bond"
        return {"events": [{"couponDate": "2026-02-01T12:00:00Z",
                            "payOneBond": {"currency": "cny", "units": "3", "nano": 500000000}}]}
    monkeypatch.setattr(bank, "call", coupons)
    assert bank.annual_payouts(None, "bond", "bond", end)["amounts"] == {"CNY": "3.5"}
    monkeypatch.setattr(bank, "call", lambda *args: {})
    assert bank.annual_payouts(None, "bond", "bond", end)["amounts"] == {}
