from datetime import date
from app.director import tinvest as bank


def test_amortization_and_offer_use_only_confirmed_principal(monkeypatch):
    info = {"maturityDate":"2028-01-01", "nominal":{"currency":"rub","units":"600"},
            "initialNominal":{"currency":"rub","units":"1000"}, "amortizationFlag":True,
            "couponQuantityPerYear":0}
    def event(day, amount, kind):
        return {"eventType":kind, "eventDate":day, "payOneBond":{"currency":"rub","units":str(amount)}}
    principal = [event("2027-07-01",200,"EVENT_TYPE_MTY"), event("2028-01-01",400,"EVENT_TYPE_MTY")]
    calls = [event("2027-10-01",390,"EVENT_TYPE_CALL")]
    def broker(_, method, request):
        if method.endswith("/BondBy"):
            return {"instrument":info}
        if method.endswith("/GetBondCoupons"):
            return {"events":[]}
        return {"events":calls if request["type"]=="EVENT_TYPE_CALL" else principal}
    monkeypatch.setattr(bank,"call",broker)
    def project():
        return bank.bond_projection(None, {"uid":"qa"}, date(2027,1,1))
    assert project()["nominal"]=="600"
    assert [p["amount"] for p in project()["terms"]["payments"]]==["200","400"]
    info["callDate"]="2027-10-01"
    assert project()["terms"]["horizon"]=="offer"
    assert [p["amount"] for p in project()["terms"]["payments"]]==["200","390"]
    calls.clear()
    assert project()["terms"] is None and "цены" in project()["reason"]
    del info["callDate"]
    principal.pop()
    assert "амортизации" in project()["reason"]
    info["floatingCouponFlag"]=True
    assert "сценарий" in project()["reason"]


def test_year_end_float_uses_published_coupon_and_stops_at_december(monkeypatch):
    info = {"maturityDate":"2028-06-01","nominal":{"units":"1000","currency":"rub"},
            "floatingCouponFlag":True,"couponQuantityPerYear":4}
    coupons = [{"couponStartDate":"2026-09-15","couponEndDate":"2026-12-15","couponDate":"2026-12-15",
                "payOneBond":{"currency":"rub","units":"18"}},
               {"couponStartDate":"2026-12-15","couponEndDate":"2027-03-15","couponDate":"2027-03-15"}]
    monkeypatch.setattr(bank,"call",lambda _, method, req: {"instrument":info} if method.endswith("BondBy") else {"events":coupons})
    def calc():
        return bank.bond_projection(None,{"uid":"test"},date(2026,12,1))
    assert calc()["terms"] is None
    assert calc()["yearEnd"]=={"version":2,"through":"2026-12-31","principal":[],
                               "coupons":{"payments":[{"day":"2026-12-15","amount":"18"}],"accruedAtEnd":None}}
    del coupons[0]["payOneBond"]
    assert calc()["yearEnd"]["coupons"] is None


def test_past_record_date_requires_evidence_for_each_account():
    class Connection:
        def __init__(self, proven):
            self.proven = proven
        def execute(self, sql, args):
            assert sql.count("%s") == len(args)
            return self
        def fetchone(self):
            return (self.proven,)
    for proven in (True, False):
        position = {"uid":"example","quantity":"3","bondProjection":{"currency":"rub","yearEnd":{
            "coupons":{"payments":[{"day":"2026-12-02","recordDay":"2026-11-30","amount":"7"}]}}}}
        bank.apply_confirmed_coupons(Connection(proven), "owner", "account", position, date(2026,12,1), True)
        calendar=position["annualPayouts"]["calendarYear"]
        assert calendar["complete"] is proven
        assert calendar["payments"] == ([{"day":"2026-12-02","amounts":{"RUB":"7"}}] if proven else [])
