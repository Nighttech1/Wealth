"""ИИ-парсер: текст пользователя → rules_payload. Fallback без LLM для тестов и офлайн."""

from __future__ import annotations

import json
import re
from typing import Any

import httpx

from app.config import settings
from app.scenario_models import ScenarioParseResponse, ScenarioRule

_SYSTEM_PROMPT = """Ты парсер финансовых сценариев. Переведи запрос пользователя в JSON.
Ответ — ТОЛЬКО валидный JSON без markdown:
{"rules":[{"target":"expenses|income|assets|investments|net_worth","multiplier":1.0,"add":0,"start_date":"YYYY-MM-DD или null","label":"кратко"}]}
Примеры target: expenses=расходы, income=доходы, assets=активы, investments=инвестиции.
multiplier=2.0 значит удвоение. start_date — с какой даты действует шок (только будущее)."""


def _heuristic_parse(text: str) -> list[dict[str, Any]]:
    """Простой разбор без LLM (тесты и режим без ключа)."""
    lower = text.lower()
    rules: list[dict[str, Any]] = []

    mult = 1.0
    if "удво" in lower or "x2" in lower or "2 раза" in lower:
        mult = 2.0
    elif "утро" in lower or "x3" in lower:
        mult = 3.0
    elif "половин" in lower or "сниз" in lower and "50" in lower:
        mult = 0.5

    target = "expenses"
    if "доход" in lower:
        target = "income"
    elif "инвест" in lower or "акци" in lower or "портфел" in lower:
        target = "investments"
    elif "актив" in lower or "капитал" in lower or "net worth" in lower:
        target = "assets"

    start_date = None
    month_map = {
        "январ": "01",
        "феврал": "02",
        "март": "03",
        "апрел": "04",
        "ма[йя]": "05",
        "июн": "06",
        "июл": "07",
        "август": "08",
        "сентябр": "09",
        "октябр": "10",
        "ноябр": "11",
        "декабр": "12",
    }
    for pattern, mm in month_map.items():
        if re.search(pattern, lower):
            year_m = re.search(r"20\d{2}", lower)
            year = year_m.group(0) if year_m else "2026"
            start_date = f"{year}-{mm}-01"
            break

    iso = re.search(r"20\d{2}-\d{2}-\d{2}", text)
    if iso:
        start_date = iso.group(0)

    if mult != 1.0 or target != "expenses" or start_date:
        rule: dict[str, Any] = {
            "target": target,
            "multiplier": mult,
            "add": 0.0,
            "label": text[:80],
        }
        if start_date:
            rule["start_date"] = start_date
        rules.append(rule)

    if not rules and ("замороз" in lower or "стоп" in lower):
        rules.append(
            {
                "target": "investments",
                "multiplier": 0.0,
                "add": 0.0,
                "label": text[:80],
            }
        )

    return rules


def _rules_from_llm_content(content: str) -> list[dict[str, Any]]:
    text = content.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    data = json.loads(text)
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        if "rules" in data and isinstance(data["rules"], list):
            return data["rules"]
        return [data]
    raise ValueError("LLM вернул неожиданный формат")


async def parse_scenario_text(text: str) -> ScenarioParseResponse:
    api_key = settings.openai_api_key.strip()
    if not api_key:
        raw = _heuristic_parse(text)
        validated = [ScenarioRule.model_validate(r).model_dump(mode="json") for r in raw]
        return ScenarioParseResponse(rules_payload=validated, rules=[ScenarioRule.model_validate(r) for r in validated], source="heuristic")

    url = f"{settings.openai_api_base_url.rstrip('/')}/chat/completions"
    body = {
        "model": "gpt-4o-mini",
        "messages": [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": text},
        ],
        "temperature": 0.1,
    }
    async with httpx.AsyncClient(timeout=60.0) as client:
        res = await client.post(
            url,
            json=body,
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        )
    if res.status_code >= 400:
        raw = _heuristic_parse(text)
        if raw:
            validated = [ScenarioRule.model_validate(r).model_dump(mode="json") for r in raw]
            return ScenarioParseResponse(
                rules_payload=validated,
                rules=[ScenarioRule.model_validate(r) for r in validated],
                source="heuristic_fallback",
            )
        raise ValueError(f"LLM error {res.status_code}: {res.text[:300]}")

    payload = res.json()
    content = payload["choices"][0]["message"]["content"]
    raw_rules = _rules_from_llm_content(content)
    validated_rules = [ScenarioRule.model_validate(r) for r in raw_rules]
    serialized = [r.model_dump(mode="json") for r in validated_rules]
    return ScenarioParseResponse(rules_payload=serialized, rules=validated_rules, source="llm")


def _template_bullets(delta: dict[str, float], scenario_name: str) -> list[str]:
    bullets: list[str] = []
    if delta.get("expense_30d"):
        bullets.append(
            f"Расходы за 30 дней: {delta['expense_30d']:+.0f} ₽ относительно базы."
        )
    if delta.get("income_30d"):
        bullets.append(
            f"Доходы за 30 дней: {delta['income_30d']:+.0f} ₽ относительно базы."
        )
    if delta.get("net_worth"):
        bullets.append(
            f"Оценка капитала: {delta['net_worth']:+.0f} ₽ при текущих правилах."
        )
    while len(bullets) < 3:
        bullets.append(f"Сценарий «{scenario_name}» меняет прогноз на будущие периоды.")
    return bullets[:3]


async def summarize_delta_bullets(
    delta: dict[str, float],
    scenario_name: str,
) -> list[str]:
    """Три буллита: LLM или шаблон."""
    api_key = settings.openai_api_key.strip()
    if not api_key:
        return _template_bullets(delta, scenario_name)

    prompt = (
        f"Сценарий: {scenario_name}. Дельта к базе (руб): {json.dumps(delta, ensure_ascii=False)}. "
        "Опиши изменения ровно 3 коротких буллита на русском. Ответ: JSON {\"bullets\":[\"...\",\"...\",\"...\"]}"
    )
    url = f"{settings.openai_api_base_url.rstrip('/')}/chat/completions"
    body = {
        "model": "gpt-4o-mini",
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.3,
    }
    async with httpx.AsyncClient(timeout=60.0) as client:
        res = await client.post(
            url,
            json=body,
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        )
    if res.status_code >= 400:
        return _template_bullets(delta, scenario_name)

    content = res.json()["choices"][0]["message"]["content"]
    try:
        data = json.loads(content.strip().removeprefix("```json").removesuffix("```"))
        bullets = data.get("bullets", [])
        if isinstance(bullets, list) and len(bullets) >= 1:
            return [str(b) for b in bullets[:3]]
    except (json.JSONDecodeError, KeyError, TypeError):
        pass
    return _template_bullets(delta, scenario_name)
