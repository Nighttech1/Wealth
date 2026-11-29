from calendar import monthrange
from datetime import date
from decimal import Decimal, ROUND_HALF_UP, localcontext
from functools import lru_cache
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

CENT = Decimal(".01")
ZERO = Decimal(0)


def money(value):
    return Decimal(str(value)).quantize(CENT, rounding=ROUND_HALF_UP)


def shift(day: date, months: int) -> date:
    year, month = divmod(day.year * 12 + day.month - 1 + months, 12)
    return date(year, month + 1, min(day.day, monthrange(year, month + 1)[1]))


class Terms(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=100)
    kind: Literal["mortgage", "financed_purchase", "loan", "purchase", "income", "expense"]
    event: date
    amount: Decimal = Field(gt=0, le=10**12, decimal_places=2)
    annual_rate: Decimal | None = Field(default=None, ge=0, le=100, decimal_places=4)
    years: int | None = Field(default=None, ge=1, le=50)
    down: Decimal | None = Field(default=None, ge=0, le=10**12, decimal_places=2)

    funding_id: str | None = Field(default=None, min_length=1, max_length=250)
    asset_rate: Decimal = Field(default=ZERO, ge=-99, le=100, decimal_places=4)

    @property
    def financed(self):
        return self.kind in ("mortgage", "financed_purchase", "loan")

    @model_validator(mode="after")
    def check_loan(self):
        loan_fields = [self.annual_rate, self.years]
        if self.kind in ("mortgage", "financed_purchase"):
            loan_fields.append(self.down)
        if self.financed and None in loan_fields:
            raise ValueError("Укажите ставку и срок кредита, а для покупки — взнос")
        if not self.financed and any(v is not None for v in [*loan_fields, self.down]):
            raise ValueError("Параметры кредита применимы к покупке в кредит или к денежному кредиту")
        if self.kind == "loan" and self.down:
            raise ValueError("У денежного кредита нет первоначального взноса")
        return self


def annuity(t: Terms):
    rate = t.annual_rate / 1200
    count = t.years * 12
    return money(t.amount * rate / (1 - (1 + rate) ** -count) if rate else t.amount / count)


def portfolios(snapshot):
    grouped = {}
    for index, a in enumerate(snapshot["assets"]):
        key = a.get("portfolio_id", f"legacy:{index}")
        row = grouped.setdefault(key, dict(id=key, name=a.get("portfolio_name") or a.get("name", "Актив"), value=ZERO))
        row["value"] += money(a["value"])
    return list(grouped.values())


@lru_cache(maxsize=2048)
def growth_factor(rate, days, length):
    return (1 + rate / 100) ** (Decimal(days) / (12 * length))


def grow(value, rate, days, length):
    if value <= 0 or not rate or not days:
        return value
    return money(value * growth_factor(rate, days, length))


def project(start, end, snapshot, terms=None, *, rates=None, budget_id=None):
    with localcontext() as ctx:
        ctx.prec = 80
        return _project(start, end, snapshot, terms, rates or {}, budget_id or "budget")


def _project(start, end, snapshot, terms, rates, budget_id):
    balances = {a["id"]: a["value"] for a in portfolios(snapshot)}
    opening = sum(balances.values(), ZERO)
    complete = bool(balances)
    balances["budget"] = ZERO
    funding = terms.funding_id if terms and terms.funding_id else "budget"
    debt = property_value = total_interest = peak_shortfall = ZERO
    first_shortfall = None
    payment = annuity(terms) if terms and terms.financed else ZERO
    last_plan = {k: None for k in ("income", "expense")}
    future_plan = {}
    for flow in last_plan:
        months = sorted(m for m,p in snapshot["plans"].items() if flow in p)
        if months:
            sums = {}
            for m in months:
                for label, value in snapshot["plans"][m][flow].items():
                    sums[label] = sums.get(label, ZERO) + money(value)
            future_plan[flow] = months[-1], {label: money(v/len(months)) for label,v in sums.items()}
    lines = []
    cursor = start.replace(day=1)
    while cursor <= end:
        length = monthrange(cursor.year, cursor.month)[1]
        first = max(cursor, start)
        last = min(cursor.replace(day=length), end)
        fraction = Decimal((last - first).days + 1) / length
        month = cursor.isoformat()[:7]
        plan = snapshot["plans"].get(month, {})
        detail = {}
        totals = {}
        for flow in last_plan:
            if flow in plan:
                last_plan[flow] = plan[flow]
            values = last_plan[flow]
            if flow in future_plan and month > future_plan[flow][0]:
                values = future_plan[flow][1]
            detail[flow] = {k: money(money(v) * fraction) for k, v in (values or {}).items()}
            totals[flow] = sum(detail[flow].values(), ZERO) if values is not None else None
        spent = principal = interest = extra_in = extra_out = ZERO
        draw = ZERO
        transaction = None
        if terms:
            event = terms.event
            month_no = (cursor.year-event.year)*12 + cursor.month-event.month
            if first <= event <= last and terms.kind in ("purchase", "mortgage", "financed_purchase", "loan"):
                transaction = event
                if terms.financed:
                    debt = terms.amount
                if terms.kind == "loan":
                    draw = debt
                else:
                    spent = terms.down if terms.financed else terms.amount
                    property_value = spent + debt
            if terms.financed and 0 < month_no <= terms.years * 12:
                due = shift(event, month_no)
                if first <= due <= last:
                    transaction = due
                    interest = money(debt * terms.annual_rate / 1200)
                    principal = debt if month_no == terms.years * 12 else min(debt, max(ZERO, payment-interest))
                    debt -= principal
            if terms.kind in ("income", "expense") and last >= event:
                recurring = money(terms.amount * Decimal((last - max(first,event)).days+1) / length)
                if terms.kind == "income":
                    extra_in = recurring
                else:
                    extra_out = recurring
        income = None if totals["income"] is None else totals["income"] + extra_in
        expense = None if totals["expense"] is None else totals["expense"] + extra_out
        flow = None if income is None or expense is None else income-expense-principal-interest-spent
        days = (last - first).days + 1
        for key, value in balances.items():
            rate = rates.get(key, ZERO)
            if key == funding and transaction:
                before = (transaction - first).days
                available = grow(value, rate, before, length) + draw - spent - principal - interest
                if available < 0 and (spent or principal or interest):
                    first_shortfall = first_shortfall or transaction.isoformat()
                    peak_shortfall = max(peak_shortfall, -available)
                balances[key] = grow(available, rate, days-before, length)
            else:
                balances[key] = grow(value, rate, days, length)
        if property_value:
            held_days = (last-max(first,terms.event)).days+1
            property_value = grow(property_value, terms.asset_rate, held_days, length)
        if flow is None:
            complete = False
        else:
            balances[budget_id] += income-expense
        total_interest += interest
        liquid = sum(balances.values(), ZERO)
        positions = dict(balances)
        if not complete:
            positions[budget_id] = None
        lines.append(dict(date=last.isoformat(), income=income, expense=expense, down=spent,
                          interest=interest, principal=principal, payment=interest+principal,
                          flow=None if flow is None else flow+draw, change=liquid-opening if complete else None,
                          property=property_value, debt=debt, gross=liquid+property_value if complete else None,
                          capital=liquid+property_value-debt if complete else None,
                          portfolios=positions, total_interest=total_interest, draw=draw,
                          first_shortfall=first_shortfall if complete or funding != budget_id else None,
                          shortfall=peak_shortfall if complete or funding != budget_id else None,
                          detail=detail, extra_income=extra_in, extra_expense=extra_out))
        cursor = shift(cursor, 1)
    return lines
