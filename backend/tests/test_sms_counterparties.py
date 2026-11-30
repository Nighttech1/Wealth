from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import pytest

from app.director import sms
from app.routers import settings_router

BASE = "/api/v1/director/sms"


@pytest.fixture
def bridge(client, db_user_id, monkeypatch):
    password = "sms-source-test-password"
    monkeypatch.setenv("WEALTH_OWNER_PASSWORD", password)
    for module in (sms, settings_router):
        monkeypatch.setattr(module, "get_or_create_default_user_id", lambda: db_user_id)
    owner = ("owner", password)
    code = client.post(BASE + "/code", auth=owner).json()["reply"].split()[-1]
    token = client.post(BASE + "/pair", json={"code": code}).json()["token"]
    phone = {"Authorization": "Bearer " + token}
    return client, owner, phone


def event(**values):
    return {"bank": "vtb", "kopecks": -100, "received_at": "2026-11-15T10:20:00Z",
            "event_id": str(uuid4()), **values}


def group(name="Север Маркет", line="food", **values):
    return {"type": "counterparty", "bank": "vtb", "direction": "outgoing",
            "counterparty_kind": "merchant", "counterparty": name, "line_id": line, **values}


def test_source_rules_and_history(bridge):
    client, owner, phone = bridge
    api = BASE + "/sources"

    def post(body):
        assert client.post(BASE + "/events", headers=phone, json=body).is_success

    def save(*changes):
        return client.put(api, auth=owner, json={"changes": changes})

    def history(**params):
        return {row["id"]: row for row in client.get(BASE + "/recent", auth=owner, params=params).json()["items"]}

    def observed(**params):
        return client.get(api, auth=owner, params=params).json()["items"]

    old = event(category="food")
    named = dict(old, counterparty_kind="merchant", counterparty="Север Маркет")
    for body in (old,named,old):
        post(body)
    second = dict(named, event_id=str(uuid4()), counterparty="СЕВЕР   маркет",
                  received_at="2026-11-14T10:20:00Z", card_suffix="4455", balance_kopecks=500)
    other_store = dict(named, event_id=str(uuid4()), counterparty="Север Маркет Экспресс")
    other_bank = dict(named, event_id=str(uuid4()), bank="tbank")
    other_kind = dict(named, event_id=str(uuid4()), counterparty_kind="person")
    incoming = dict(named, event_id=str(uuid4()), kopecks=500, category=None)
    locked = dict(named, event_id=str(uuid4()))
    for body in (second,other_store,other_bank,other_kind,incoming,locked):
        post(body)
    own = event(kopecks=700, category="own-transfer", counterparty_kind="person", counterparty="Иван Иванов")
    post(own)
    post(dict(own, category=None))
    unnamed = event(kopecks=400)
    post(unnamed)

    def one(body, line):
        return {"type":"operation","id":body["event_id"],"line_id":line}

    assert client.get(api, headers=phone).status_code == 401
    assert client.put(api, headers=phone, json={"changes":[group()]}).status_code == 401
    assert save(group("Несуществующий")).status_code == 422
    assert save(group(line="income-gip")).status_code == 422
    assert save(group(), one(unnamed, "food")).status_code == 422
    assert observed(bank="vtb",direction="outgoing", q="СЕВЕР")[0]["line_id"] is None
    assert save(group(line="transport"),one(locked, "medicine"),one(unnamed,"income-gip")).is_success
    raw = history()[named["event_id"]]["parser_key"]
    default = client.put("/api/v1/settings/category-mappings", auth=owner,
                         json={"bank_key":"vtb","changes":{raw:"clothes"}})
    assert default.is_success
    newer = dict(named,event_id=str(uuid4()))
    for body in (newer,old,locked):
        post(body)
    rows = history()
    assert rows[locked["event_id"]]["line_id"] == "medicine"
    assert rows[unnamed["event_id"]]["category_locked"]
    for body in (old,second,newer):
        assert rows[body["event_id"]]["line_id"] == "transport"
    assert rows[other_store["event_id"]]["line_id"] == rows[other_kind["event_id"]]["line_id"] == "clothes"
    assert rows[other_bank["event_id"]]["line_id"] == "food"
    assert rows[incoming["event_id"]]["line_id"] is None
    assert rows[own["event_id"]]["line_id"] == "own-transfer"
    assert rows[own["event_id"]]["counterparty"] is None
    matches = history(q="СЕВЕР МАР")
    assert len(matches) == 8
    assert set(history(counterparty="север   Маркет", counterparty_kind="merchant", bank="vtb", direction="out")) == {
        body["event_id"] for body in (old,second,newer,locked)
    }
    assert save(group(line="own-transfer")).is_success
    fact = client.get(BASE+"/budget-fact", auth=owner, params={"month":"2026-11"}).json()["items"]
    assert sum(r["count"] for r in fact) == 6
    grouped = observed(bank="vtb",direction="outgoing",q="север")
    assert len(grouped) == 3
    common = next(r for r in grouped if r["line_id"] == "own-transfer")
    assert common["count"] == 4 and common["kopecks"] == -100
    assert observed(q="4455") == [common]
    whole = observed()
    pages = [row for offset in range(0,len(whole),2) for row in observed(offset=offset,limit=2)]
    assert pages == whole
    assert {r["id"] for r in whole if r["type"]=="operation"} == {own["event_id"],unnamed["event_id"]}
    assert save(group(line=None), one(unnamed,None), one(locked,None)).is_success
    rows = history()
    for body in (old,second,locked,newer):
        assert rows[body["event_id"]]["line_id"] == "clothes"
        assert not rows[body["event_id"]]["category_locked"]
    assert rows[unnamed["event_id"]]["line_id"] is None


def test_name_validation_and_immutable_replay(bridge):
    client, owner, phone = bridge
    body = event(counterparty_kind="person",counterparty="Ирина К.")
    for invalid in [
        {"body":"текст"}, {"counterparty":"Оплата 100 руб. Остаток 1000"},
        {"counterparty":"Иван 4276 1234 5678 9012"}, {"counterparty":"Иван\u202eК."},
        {"counterparty":"КОД 568"}, {"counterparty":"https://example.ru"},
        {"counterparty":"гость@example.ru"}, {"counterparty":"Имя\n451"},
        {"counterparty_kind":"merchant","counterparty":"SMS CODE 1234"},
        {"counterparty_kind":"merchant","counterparty":"МИР *1234"},
        {"counterparty_kind":None}, {"counterparty":None},
        {"counterparty_kind":"произвольное поле"}, {"counterparty":"Банк " * 20},
    ]:
        assert client.post(BASE+"/events",headers=phone,json={**body,**invalid}).status_code == 422
    assert not client.get(BASE+"/sources",auth=owner).json()["items"]
    assert client.post(BASE+"/events",headers=phone,json=body).is_success
    assert client.post(BASE+"/events",headers=phone,json={**body,"kopecks":-500}).status_code == 409
    assert client.post(BASE+"/events",headers=phone,json={**body,"counterparty":"Ирина А."}).is_success
    row, = client.get(BASE+"/recent",auth=owner).json()["items"]
    assert (row["counterparty"],row["kopecks"]) == ("Ирина К.",-100)
    for name in ("OZON.RU","YA_EDA","SHOP 1234"):
        assert client.post(BASE+"/events",headers=phone,
                           json=event(counterparty_kind="merchant",counterparty=name)).is_success


def test_store_branch_enriches_existing_transaction_once(bridge):
    client, owner, phone = bridge
    old = event(category="food")
    named = {**old, "counterparty_kind": "merchant", "counterparty": "ТК Lenta-321"}
    for message in (old, named, named, old):
        assert client.post(BASE+"/events", headers=phone, json=message).is_success
    row, = client.get(BASE+"/recent", auth=owner).json()["items"]
    assert (row["id"], row["counterparty"], row["kopecks"]) == (old["event_id"], "ТК Lenta-321", -100)


def test_concurrent_save_and_ingestion(bridge):
    client, owner, phone = bridge
    named = event(counterparty="QA Market",counterparty_kind="merchant",category="food")
    assert client.post(BASE+"/events",headers=phone,json=named).is_success
    barrier = Barrier(3)
    def ingest():
        barrier.wait()
        return client.post(BASE+"/events",headers=phone,json=dict(named,event_id=str(uuid4())))
    def save():
        barrier.wait()
        return client.put(BASE+"/sources",auth=owner,json={"changes":[group("QA Market","transport")]})
    def fallback():
        barrier.wait()
        return client.put("/api/v1/settings/category-mappings",auth=owner,
                          json={"bank_key":"vtb","changes":{"SMS · Хавчик":"clothes"}})
    with ThreadPoolExecutor(max_workers=3) as pool:
        requests = [pool.submit(f) for f in (ingest,save,fallback)]
        assert all(job.result(timeout=20).is_success for job in requests)
    rows = client.get(BASE+"/recent",auth=owner).json()["items"]
    assert len(rows)==2
    assert all(row["line_id"]=="transport" for row in rows)


@pytest.mark.parametrize("flow,amount,default,fallback", [
    ("expense",-35000,"food","exp-unmapped"), ("income",50000,"income-gip","inc-unmapped"),
])
def test_remove_used_category_tree(bridge, db_user_id, flow, amount, default, fallback):
    from app.db import db_connection
    client, owner, phone = bridge
    url = BASE + "/categories"
    child = client.post(url, auth=owner, json={"title":"Дочерняя","flow":flow,"parent_id":default}).json()["id"]
    sms_event = event(kopecks=amount, category=default, counterparty="Север", counterparty_kind="merchant")
    assert client.post(BASE+"/events", headers=phone, json=sms_event).is_success
    rule = group("Север",child,direction="incoming" if amount>0 else "outgoing")
    assert client.put(BASE+"/sources",auth=owner,json={"changes":[rule]}).is_success
    with db_connection() as conn:
        conn.execute("""INSERT INTO director_period_values(user_id,scope,target,month,metric,amount) VALUES
            (%s,'budget',%s,'2026-11-01','fact',601),(%s,'budget',%s,'2026-11-01','plan',730)""",
            (db_user_id,child,db_user_id,default))
    for attempt in range(2):
        response=client.request("DELETE",url+"/"+default,auth=owner,json={"flow":flow})
        assert response.is_success, response.text
    result=client.get(url,auth=owner).json()
    assert default not in [x["id"] for x in result["categories"]]
    assert result["deleted"] == {default:flow,child:flow}
    assert client.post(BASE+"/events",headers=phone,json=sms_event).is_success
    history=client.get(BASE+"/recent",auth=owner).json()["items"]
    assert [(item["id"],item["line_id"],item["kopecks"]) for item in history]==[(sms_event["event_id"],fallback,amount)]
    assert client.get(BASE+"/budget-fact?month=2026-11",auth=owner).json()["items"][0]["kopecks"]==60100
    with db_connection() as conn:
        assert conn.execute("SELECT target,amount FROM director_period_values WHERE user_id=%s AND metric='plan'",(db_user_id,)).fetchone()==(fallback,730)
    assert client.request("DELETE",url+"/"+fallback,auth=owner,json={"flow":flow}).status_code==422
    assert client.post(url, auth=owner,json={"flow":flow,"title":"Новая","parent_id":child}).status_code==409
    assert client.post(url, auth=owner,json={"flow":flow,"title":"Дочерняя"}).is_success
