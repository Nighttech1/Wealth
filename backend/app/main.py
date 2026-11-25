import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.director.tinvest import router as tinvest_router
from app.director.sms import router as sms_router
from app.director.sessions import router as sessions_router
from app.director.access import owner_access
from app.forecast.router import router as forecast_router
from app.director.router import router as director_router
from app.config import settings
from app.routers.ai_router import router as ai_router
from app.routers.assets_router import router as assets_router
from app.routers.auth_router import router as auth_router
from app.routers.budget_router import router as budget_router
from app.routers.dashboard_router import router as dashboard_router
from app.routers.ingest import router as ingest_router
from app.routers.investments_router import router as investments_router
from app.routers.scenarios_router import router as scenarios_router
from app.routers.parsing_router import router as parsing_router
from app.routers.settings_router import router as settings_router
from app.routers.transactions_router import router as transactions_router
from app.routers.backup_router import router as backup_router
from app.routers.sync_router import router as sync_router

_origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
_localhost_origin_regex = (
    r"https?://(localhost|127\.0\.0\.1)(:\d+)?$"
    if settings.cors_allow_localhost_regex
    else None
)

app = FastAPI(title="Wealth Symmetry API", version="0.4.1")
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_origin_regex=_localhost_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.middleware("http")(owner_access)
app.include_router(director_router)
app.include_router(forecast_router)
app.include_router(sms_router)
app.include_router(tinvest_router)
app.include_router(sessions_router)
app.include_router(ai_router)
app.include_router(ingest_router)
app.include_router(auth_router)
app.include_router(assets_router)
app.include_router(transactions_router)
app.include_router(dashboard_router)
app.include_router(budget_router)
app.include_router(investments_router)
app.include_router(scenarios_router)
app.include_router(settings_router)
app.include_router(parsing_router)
app.include_router(backup_router)
app.include_router(sync_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/db/health", response_model=None)
def db_health():
    """Проверка подключения к PostgreSQL (DATABASE_URL). Без URL — 200 и skipped."""
    dsn = os.environ.get("DATABASE_URL", "").strip()
    if not dsn:
        return JSONResponse(
            status_code=200,
            content={"db": "skipped", "detail": "DATABASE_URL not set"},
        )
    try:
        from psycopg import connect

        with connect(dsn) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                cur.fetchone()
    except Exception as exc:  # noqa: BLE001
        return JSONResponse(
            status_code=503,
            content={"db": "error", "detail": str(exc)},
        )
    return {"db": "ok"}
