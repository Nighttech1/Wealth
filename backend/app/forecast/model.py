from calendar import monthrange
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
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
    kind: Literal["mortgage", "purchase", "income", "expense"]
    event: date
    amount: Decimal = Field(gt=0, le=10**12, decimal_places=2)
    annual_rate: Decimal | None = Field(default=None, ge=0, le=100, decimal_places=4)
    years: int | None = Field(default=None, ge=1, le=50)
    down: Decimal | None = Field(default=None, ge=0, le=10**12, decimal_places=2)

    @model_validator(mode="after")
    def check_loan(self):
        loan_fields = [self.annual_rate, self.years, self.down]
        if self.kind == "mortgage" and None in loan_fields:
            raise ValueError("Укажите ставку, срок ипотеки и первоначальный взнос")
        if self.kind != "mortgage" and any(v is not None for v in loan_fields):
            raise ValueError("Параметры кредита применимы к ипотеке")
        return self


def annuity(t: Terms):
    rate = t.annual_rate / 1200
    count = t.years * 12
    return money(t.amount * rate / (1 - (1 + rate) ** -count) if rate else t.amount / count)


def project(start, end, snapshot, terms=None):
    """Amounts in RUB. Opening position is as of start of the Moscow day."""
    balance = debt = property_value = ZERO
    payment = annuity(terms) if terms and terms.kind == "mortgage" else ZERO
    opening = sum((money(a["value"]) for a in snapshot["assets"]), ZERO)
    complete = bool(snapshot["assets"])
    last_plan = {k: None for k in ("income", "expense")}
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
            detail[flow] = {k: money(money(v) * fraction) for k, v in (values or {}).items()}
            totals[flow] = sum(detail[flow].values(), ZERO) if values is not None else None
        spent = principal = interest = extra_in = extra_out = ZERO
        if terms:
            event = terms.event
            month_no = (cursor.year-event.year)*12 + cursor.month-event.month
            if first <= event <= last:
                if terms.kind in ("purchase", "mortgage"):
                    spent = terms.amount if terms.kind == "purchase" else terms.down
                    property_value += spent
                    if terms.kind == "mortgage":
                        property_value += terms.amount
                        debt = terms.amount
            if terms.kind == "mortgage" and 0 < month_no <= terms.years * 12 and first <= shift(event, month_no) <= last:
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
        if flow is None:
            complete = False
        else:
            balance += flow
        lines.append(dict(date=last.isoformat(), income=income, expense=expense, down=spent,
                          interest=interest, principal=principal, payment=interest+principal,
                          flow=flow, change=balance if complete else None, property=property_value,
                          debt=debt, gross=opening+balance+property_value if complete else None,
                          capital=opening+balance+property_value-debt if complete else None,
                          detail=detail, extra_income=extra_in, extra_expense=extra_out))
        cursor = shift(cursor, 1)
    return lines
