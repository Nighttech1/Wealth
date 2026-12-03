import hashlib
import json
import re
from datetime import date
from pathlib import Path

from app.director.tinvest import balances
from app.services.user_app_state_service import get_user_app_state
from .model import money, shift

TEMPLATE_DIGESTS = frozenset(json.loads(Path(__file__).with_name("legacy_template_digests.json").read_text()))
IIS = re.compile(r"(?:^|[^а-я])иис(?:$|[^а-я])", re.I)


def template_digest(category):
    def cents(value):
        return int(money(value) * 100)

    items = sorted((item["id"], item["name"], cents(item["valueRub"])) for item in category["items"])
    signature = [category["id"], category["title"], cents(category["totalRub"]), items]
    encoded = json.dumps(signature, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def template(category):
    return template_digest(category) in TEMPLATE_DIGESTS


def normalize(name):
    return re.sub(r"[^а-яa-z0-9]", "", name.lower().replace("ё", "е"))


def is_iis(source):
    return source["origin"] == "broker" and (source["account_type"] == "ACCOUNT_TYPE_TINKOFF_IIS"
                                               or IIS.search(source["name"]))


def asset_rows(categories, bank):
    sources = bank["items"]
    manual = {i["id"]: i for c in categories for i in c["items"]}
    used = {s["asset_id"] for s in sources if s["asset_id"] in manual}
    single_iis = sum(bool(is_iis(s)) for s in sources) == 1
    result = []
    for source in sources:
        link = source["asset_id"]
        if link == "@skip":
            continue
        if not link:
            name = normalize(source["name"])
            matches = [i["id"] for i in manual.values() if i["id"] not in used and
                       (normalize(i["name"]) == name or single_iis and is_iis(source) and IIS.search(i["name"]))]
            if len(matches) == 1 and sum(normalize(s["name"]) == name for s in sources) == 1:
                used.add(matches[0])
        result.append(dict(portfolio_id=source["id"], portfolio_name=source["name"], name=source["name"], value=str(money(source["amount"])), origin=source["origin"]))
    for c in categories:
        if c["id"] not in bank["confirmed_categories"] and (template(c) or
            (c["id"] in {"акции","облигации","фондовый_рынок_прочее"} and c["items"] and
             all(i["id"].startswith(c["id"] + "_") for i in c["items"]) and
             any(s["origin"] == "broker" and s["asset_id"] != "@skip" for s in sources)) or any(
            s["asset_id"] not in ("@skip", "@separate") and
            (s["id"] == c["id"] or normalize(s["name"]) == normalize(c["title"])) for s in sources)):
            continue
        for i in c["items"]:
            if i["id"] not in used:
                result.append(dict(portfolio_id="manual:"+c["id"], portfolio_name=c["title"], name=i["name"], value=str(money(i["valueRub"])), origin="manual"))
        if not c["items"] and (c["totalRub"] or c["id"] in bank["confirmed_categories"]):
            result.append(dict(portfolio_id="manual:"+c["id"], portfolio_name=c["title"], name=c["title"], value=str(money(c["totalRub"])), origin="manual"))
    return result


def budget_plans(years, snapshots, start):
    plans = {}
    for year, rows in years.items():
        for idx in range(12):
            month = shift(date(int(year), 2, 1), idx).isoformat()[:7]
            if month < start.isoformat()[:7]:
                continue
            saved = snapshots.get(f"{year}:{idx}", {})
            plan, flow = {}, None
            for row in rows:
                if row["kind"] == "section":
                    flow = {"income":"income", "expenses":"expense"}.get(row["id"])
                elif flow and row["kind"] == "line":
                    cells = row["months"]
                    if len(cells) == 11:
                        cells = [None, *cells]
                    value = saved.get(row["id"], cells[idx] if idx < len(cells) else None)
                    if value is not None:
                        values = plan.setdefault(flow, {})
                        label = row.get("label") or row["id"]
                        values[label] = str(money(value) + money(values.get(label, 0)))
            if plan:
                plans[month] = plan
    return plans


def capture(owner, day):
    state = get_user_app_state(owner) or {}
    keys = state.get("keys", {})
    def read(key):
        return json.loads(keys.get(key, "{}"))
    bank = balances()
    assets = asset_rows(read("finance-portfolio").get("categories", []), bank)
    plans = budget_plans(read("finance-budget-store").get("rowsByYear", {}),
                         read("finance-budget-plan-snapshots"), day)
    warnings = []
    if not assets:
        warnings.append("Нет подтверждённых стартовых активов.")
    if not any(r["origin"] in {"vtb", "tbank"} for r in assets):
        warnings.append("В стартовых активах нет остатков банковских карт.")
    current = plans.get(day.isoformat()[:7], {})
    for key, title in [("income","доходов"), ("expense","расходов")]:
        if key not in current:
            warnings.append(f"Нет плана {title} на стартовый месяц. Полный денежный поток и капитал пока не рассчитаны.")
    return dict(start=day.isoformat(), assets=assets, plans=plans, warnings=warnings, version=2)
