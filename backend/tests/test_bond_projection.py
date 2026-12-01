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
