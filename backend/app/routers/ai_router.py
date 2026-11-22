"""Прокси к Polza AI (OpenAI-совместимый API) — обходит CORS в браузере."""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

from app.config import settings

router = APIRouter(prefix="/api/v1/ai", tags=["ai"])

_DEFAULT_UPSTREAM = "https://polza.ai/api/v1"


def _api_key_from_request(request: Request) -> str:
    """Ключ: сначала из .env, иначе из Authorization (ключ из настроек в браузере)."""
    env_key = settings.openai_api_key.strip()
    if env_key:
        return env_key
    auth = request.headers.get("Authorization", "").strip()
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
        if token and token.lower() != "proxy":
            return token
    return ""


def _upstream_base_from_request(request: Request) -> str:
    custom = request.headers.get("X-OpenAI-Base-Url", "").strip().rstrip("/")
    if custom and not settings.openai_api_key:
        return custom
    return settings.openai_api_base_url.rstrip("/") or _DEFAULT_UPSTREAM


@router.post("/chat/completions")
async def proxy_chat_completions(request: Request) -> JSONResponse:
    """Пересылает запрос к upstream; ключ — из .env или Authorization."""
    api_key = _api_key_from_request(request)
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail=(
                "API-ключ Polza AI не задан. Укажите его в Настройки → ИИ "
                "или добавьте POLZA_API_KEY в .env и перезапустите API."
            ),
        )

    try:
        body = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=f"Некорректный JSON: {exc}") from exc

    upstream = _upstream_base_from_request(request)
    url = f"{upstream}/chat/completions"

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            res = await client.post(
                url,
                json=body,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Не удалось связаться с ИИ API: {exc}",
        ) from exc

    try:
        payload = res.json()
    except Exception:
        payload = {"detail": res.text[:500]}

    return JSONResponse(status_code=res.status_code, content=payload)
