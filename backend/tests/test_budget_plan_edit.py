from app.director import router


def test_plan_cell_edits_preserve_other_months_and_reject_stale_writes(client, db_user_id, monkeypatch):
    password = "a-private-test-password"
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", password)
    monkeypatch.setattr(router, "get_or_create_default_user_id", lambda: db_user_id)
    path = "/api/v1/director/budget-plan"
    auth = ("owner", password)
    base = {"target": "food", "month": "2026-12", "amount": 351.07, "previous": None}
    assert client.put(path, json=base).status_code == 401
    assert client.put(path, json=base, auth=auth).json()["amount"] == 351.07
    assert client.put(path, json=base, auth=auth).is_success
    assert client.put(path, json={**base,"amount":25,"month":"2027-01"}, auth=auth).is_success
    assert client.put(path, json={**base,"amount":90}, auth=auth).status_code == 409
    assert client.put(path, json={**base,"previous":351.07,"amount":None}, auth=auth).json()["cleared"]
    assert client.put(path, json={**base,"amount":0}, auth=auth).is_success
    records = client.get("/api/v1/director/period-values",auth=auth).json()["items"]
    assert [(r["month"],r["amount"],r.get("cleared",False)) for r in records] == [
        ("2026-12",0,False),("2027-01",25,False)]
    assert client.put(path, json={**base,"amount":-1}, auth=auth).status_code == 422
