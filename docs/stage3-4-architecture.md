# Этапы 3–4: архитектура (роль Architect)

## Этап 3 — дизайн (Stitch → спецификация)

Источник: `stitch_futuristic_neon_finance_interface/.../luminous_fintech/DESIGN.md` и HTML-макеты.

| Экран Stitch | Маршрут Flutter | Назначение |
|--------------|-----------------|------------|
| dashboard | `/` (Nexus) | Сводка, графики, статус API |
| assets_overview | `/vault` | Список активов |
| transactions_history | `/pulse` | История операций |
| budgets_goals | `/targets` | Бюджеты и цели (UI + заглушки) |
| market_insights | `/insight` | Рыночная аналитика (UI + заглушки) |

Токены: фон `#0B0E14`, primary cyan `#00DBE9`, success `#2FF801`, шрифты Sora / Hanken Grotesk / JetBrains Mono, glass-панели с blur.

## Этап 4 — Flutter Web + API

```
frontend/          — Flutter Web (localhost, порт 8080 по умолчанию)
backend/app/       — FastAPI: auth JWT, assets, transactions, dashboard, CORS
```

### API (localhost:18080)

| Метод | Путь | Описание |
|-------|------|----------|
| POST | `/api/v1/auth/login` | Вход по email (личная версия) |
| GET | `/api/v1/dashboard` | Сводка для Nexus |
| GET | `/api/v1/assets` | Активы пользователя |
| GET | `/api/v1/transactions` | Транзакции (limit, offset) |

Авторизация: `Authorization: Bearer <JWT>`.

### Запуск

1. `.\scripts\start-local.ps1` — API + Postgres  
2. `.\scripts\start-web.ps1` — Flutter Web  
3. Браузер: UI → `http://localhost:18080`
