import os


def _env(key: str, default: str = "") -> str:
    return os.environ.get(key, default).strip()


class Settings:
    database_url: str = _env("DATABASE_URL")
    ingest_api_key: str = _env("INGEST_API_KEY", "dev-ingest-key-change-me")
    jwt_secret: str = _env("JWT_SECRET", "dev-jwt-secret-change-me")
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = int(_env("JWT_EXPIRE_HOURS", "168") or "168")
    cors_origins: str = _env("CORS_ORIGINS", "")
    # Локальная разработка: Flutter Web в Chrome открывается на случайном порту.
    cors_allow_localhost_regex: bool = _env("CORS_ALLOW_LOCALHOST_REGEX", "1") != "0"
    dev_user_email: str = _env("DEV_USER_EMAIL", "owner@finance.local")
    openai_api_key: str = _env("POLZA_API_KEY", "") or _env("OPENAI_API_KEY", "")
    openai_api_base_url: str = (
        _env("POLZA_API_BASE_URL", "") or _env("OPENAI_API_BASE_URL", "https://polza.ai/api/v1")
    )


settings = Settings()
