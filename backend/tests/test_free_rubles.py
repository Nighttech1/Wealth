"""Broker fixtures never call a live account."""
import json

import pytest

from app.director.free_rubles import build_cash


def rub(units, nano=0):
    return {"currency": "rub", "units": str(units), "nano": nano}


def snapshot(cash, limit, *, gross=None, block=0, guarantee=0, account="ACCOUNT_TYPE_TINKOFF"):
    positions = {"money": [rub(cash)], "blocked": [rub(block)]}
    portfolio = {"totalAmountPortfolio": rub(100_000), "positions": []}
    if gross is not None:
        portfolio["positions"].append({"instrumentUid": "ruble", "instrumentType": "currency",
                                       "quantity": {"units": str(gross)}})
    withdraw = None if limit is None else {
        "money": [rub(limit)], "blocked": [rub(block)], "blockedGuarantee": [rub(guarantee)]}
    return build_cash(positions, portfolio, withdraw, account, {"ruble": {"denomination": "rub"}})


@pytest.mark.parametrize("cash,already_counted", [(8000, True), (10000, False)])
def test_block_counted_once_and_cancellation(cash, already_counted):
    observed = snapshot(cash, 6500, gross=10000, block=2000)
    assert observed["buy"]["kopecks"] == 800000
    assert observed["withdraw"]["kopecks"] == 650000
    assert observed["withdraw_tax_status"] == "not_confirmed"
    assert observed["adjustments"][0]["already_in_buy"] is already_counted
    assert json.loads(json.dumps(observed)) == observed
    cancelled = snapshot(10000, 10000, gross=10000)
    assert cancelled["buy"]["kopecks"] == cancelled["withdraw"]["kopecks"] == 1000000


def test_investment_account_allows_purchase_without_ordinary_withdrawal():
    report = snapshot(12000, None, account="ACCOUNT_TYPE_TINKOFF_IIS")
    assert report["buy"]["kopecks"] == 1200000
    assert report["withdraw"]["kopecks"] == 0
    assert report["withdraw"]["status"] == "restricted"


@pytest.mark.parametrize("cash,debt", [(0, 0), (-25, 2500)])
def test_no_own_funds_even_if_broker_offers_margin(cash, debt):
    report = snapshot(cash, 100000)
    assert report["buy"]["kopecks"] == 0
    assert report["withdraw"]["kopecks"] == 0
    assert report["debt_kopecks"] == debt


def test_futures_collateral_and_pending_settlement():
    report = snapshot(8000, 5000, gross=10000, block=2000, guarantee=1000)
    assert report["buy"]["kopecks"] == 700000
    assert report["withdraw"]["kopecks"] == 500000
    assert snapshot(10000, 15000, guarantee=1000)["withdraw"]["kopecks"] == 900000


def test_missing_withdrawal_does_not_hide_spot_cash():
    report = snapshot(8000, None)
    assert report["buy"]["kopecks"] == 800000
    assert report["withdraw"]["status"] == "error"
    assert report["withdraw"]["kopecks"] is None
    futures = build_cash({"money": [rub(100)], "futures": [{"balance": 1}]}, {}, None, "ACCOUNT_TYPE_TINKOFF")
    assert futures["buy"]["kopecks"] is None


@pytest.mark.parametrize("positions,status", [
    ({"limitsLoadingInProgress": True}, "loading"),
    ({"money": [{"currency": "usd", "units": "100"}]}, "unknown"),
    ({"money": [rub(1), rub(2)]}, "unknown"),
    ({"money": [rub("NaN")]}, "unknown"),
    ({"money": [rub(500), {"currency": "usd", "units": "-5"}]}, "unknown"),
    ({"money": [rub(8000)], "blocked": [rub(2000)]}, "unknown"),
])
def test_no_fallback_to_assets_or_unverified_margin(positions, status):
    portfolio = {"positions": [
        {"instrumentType": "currency", "ticker": "USD", "currentPrice": rub(100), "quantity": rub(10000)},
        {"instrumentType": "etf", "ticker": "RUB", "quantity": rub(10000), "currentPrice": rub(1)},
    ], "totalAmountPortfolio": rub(100000)}
    report = build_cash(positions, portfolio, {"money": [rub(500)]}, "ACCOUNT_TYPE_TINKOFF")
    assert report["buy"]["status"] == status
    assert report["buy"]["kopecks"] is None
    assert report["withdraw"]["kopecks"] is None


def test_precision_and_missing_limit():
    report = build_cash({"money": [rub(12, 999999999)]}, {}, {}, "ACCOUNT_TYPE_TINKOFF")
    assert report["buy"]["kopecks"] == 1299
    assert report["withdraw"]["status"] == "unknown"
    assert report["withdraw"]["kopecks"] is None


def test_mismatched_or_unknown_account():
    assert snapshot(9000, 8000, gross=10000, block=2000)["buy"]["kopecks"] is None
    assert snapshot(10000, 5000, account=None)["withdraw"]["kopecks"] is None


@pytest.mark.parametrize("money,expected", [(10000, 800000), (8000, 800000), (9000, None)])
def test_withdrawal_only_hold(money, expected):
    report = build_cash({"money": [rub(10000)]}, {}, {"money": [rub(money)], "blocked": [rub(2000)]},
                        "ACCOUNT_TYPE_TINKOFF")
    assert report["withdraw"]["kopecks"] == expected
