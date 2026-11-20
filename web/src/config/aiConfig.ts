/** Вшитый ключ и прокси — не нужно вводить в настройках при каждом запуске. */
export const EMBEDDED_AI_API_KEY =
  import.meta.env.VITE_AI_API_KEY?.trim() || "proxy";

/** Базовый URL API: в production без env — тот же домен (/api проксируется nginx). */
export function resolveFinanceApiBase(
  envValue: string | undefined,
  isProd: boolean,
): string {
  const trimmed = envValue?.trim();
  if (trimmed) return trimmed.replace(/\/$/, "");
  return isProd ? "" : "http://localhost:18080";
}

export const FINANCE_API_BASE = resolveFinanceApiBase(
  import.meta.env.VITE_FINANCE_API_BASE_URL,
  import.meta.env.PROD,
);

/** Через наш FastAPI — без CORS (ключ Polza AI в .env или в настройках браузера). */
export const DEFAULT_AI_API_BASE_URL = `${FINANCE_API_BASE}/api/v1/ai`;

export function isServerAiProxy(baseUrl: string): boolean {
  return baseUrl.replace(/\/$/, "").endsWith("/api/v1/ai");
}

/** Реальный ключ пользователя (не пустой и не заглушка «proxy»). */
export function isEffectiveAiKey(key: string): boolean {
  const k = key.trim();
  return k.length > 0 && k.toLowerCase() !== "proxy";
}

/** Polza AI — OpenAI-совместимый агрегатор (https://polza.ai/docs/glavnoe/quickstart). */
export const POLZA_API_URL = "https://polza.ai/api/v1";

/** Куда прокси пересылает запрос по умолчанию. */
export const DEFAULT_AI_UPSTREAM_URL = POLZA_API_URL;
