"""Moving-average acquisition cost of the broker's settled, uninvested cash."""
from datetime import date
from decimal import Decimal, InvalidOperation
from urllib.request import urlopen
import xml.etree.ElementTree as ET

from psycopg.types.json import Jsonb
from .valuation import SOURCE, parse_rates


class HistoricalRates:
    def __init__(self, conn):
        self.conn = conn
        self.days = {}
        # Fill a long history over successive synchronizations without delaying portfolio updates.
        self.request_budget = 8

    def __call__(self, day: date):
        if day in self.days:
            return self.days[day]
        row = self.conn.execute("SELECT rates FROM wealth_historical_fx WHERE requested_day=%s", (day,)).fetchone()
        rates = row[0] if row else {}
        if not row and self.request_budget:
            self.request_budget -= 1
            try:
                with urlopen(SOURCE + "?date_req=" + day.strftime("%d/%m/%Y"), timeout=3) as response:
                    effective, rates = parse_rates(response.read(524288))
                if effective > day:
                    rates = {}
                else:
                    self.conn.execute("""INSERT INTO wealth_historical_fx VALUES (%s,%s,%s)
                        ON CONFLICT(requested_day) DO NOTHING""", (day, effective, Jsonb(rates)))
            except (OSError, ValueError, KeyError, InvalidOperation, ET.ParseError):
                rates = {}
                self.request_budget = 0
        self.days[day] = rates
        return rates


class CashBalance:
    def __init__(self):
        self.quantity = Decimal(0)
        # Each entry is total historical consideration, expressed in a reporting currency.
        self.costs = {}

    def post(self, delta, consideration, paid_in, rates):
        previous = self.quantity
        self.quantity += delta
        if self.quantity <= 0:
            self.costs = {}
            return
        if delta < 0:
            self.costs = {c: cost * self.quantity / previous for c, cost in self.costs.items()}
            return
        if not consideration or not paid_in:
            # A transfer in has no verified purchase cost. The basis becomes known again at flat.
            self.costs = {}
            return
        if previous < 0:
            consideration *= self.quantity / delta
        addition = {paid_in: consideration}
        if paid_in in rates:
            rub = consideration * Decimal(str(rates[paid_in]))
            addition.update({c: rub / Decimal(str(rate)) for c, rate in rates.items() if rate > 0})
            addition[paid_in] = consideration
        self.costs = addition if previous <= 0 else {
            c: cost + addition[c] for c, cost in self.costs.items() if c in addition
        }


def cash_costs(positions, rows, historical_rates):
    accounts = {p["instrument"]: CashBalance() for p in positions if p["kind"] == "available_cash"}
    if not accounts:
        return
    for day, payment, paid_in, unit, units in rows:
        # A currency trade has both a consideration leg and an instrument leg.
        # Other operations (fees, transfers, security settlements) have only the cash leg.
        if unit == "?":
            # Could refer to any of these cash balances. Wait for a complete broker record.
            return
        paid_in = paid_in.upper() if paid_in else None
        if payment is None:
            if paid_in in accounts or unit in accounts:
                return
            continue
        is_trade = unit and units and unit != paid_in and payment * units < 0
        if unit in accounts and not is_trade:
            return
        rates = historical_rates(day) if is_trade and (
            (units > 0 and unit in accounts) or (payment > 0 and paid_in in accounts)) else {}
        if payment and paid_in in accounts:
            accounts[paid_in].post(payment, -units if is_trade and payment > 0 else None, unit, rates)
        if is_trade and unit in accounts:
            accounts[unit].post(units, -payment if units > 0 else None, paid_in, rates)
    for position in positions:
        if position["kind"] != "available_cash":
            continue
        state = accounts[position["instrument"]]
        gross = Decimal(position.get("grossQuantity", position["quantity"]))
        if state.quantity <= 0 or abs(state.quantity - gross) > Decimal("0.000000001"):
            continue
        if state.costs:
            position["cashUnitCosts"] = {code: str(value / state.quantity) for code, value in state.costs.items()}


def enrich_cash(conn, owner, account, positions, rates):
    rows = conn.execute("""SELECT (occurred_at AT TIME ZONE 'Europe/Moscow')::date, amount,
        currency, fx_unit, fx_quantity FROM tinvest_movements WHERE user_id=%s AND account_id=%s
        ORDER BY occurred_at, operation_id""", (owner, account))
    cash_costs(positions, rows, rates)
