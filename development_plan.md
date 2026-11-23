# План разработки финансового веб-приложения

[История операций и автоматический факт бюджета — чеклист и недельный план](docs/TRANSACTION_HISTORY_PLAN.md)

Основной roadmap проекта. Роли: **Architect**, **Coder**, **Tester**, **Fixer**. Этап закрывается только после успешных проверок (тестов) на **localhost**.

**Стек:** PostgreSQL (без Supabase) → сначала Docker на ноутбуке, затем VPS. Авторизация — FastAPI (JWT / `user_id`).

**Архитектура сценариев:** `architecture scenarios.txt` → модуль 5 в `Architecture.txt`.

### Стратегия продукта

1. **Сейчас — личная версия:** браузерное приложение только для вас (Flutter Web + API + PostgreSQL).
2. **Позже — масштабирование:** массовый доступ, мобильное приложение, локальная БД на устройстве.

### Порядок оставшихся крупных блоков

| № | Блок | Когда |
|---|------|--------|
| 1 | **Динамические сценарии** (Rolling Forecast) | ✅ этап 5 |
| 2 | **Парсеры банков** + Chrome-расширение | **Следующий** — этап 6 |
| 3 | **Вынос на VPS** + смена пароля / firewall | После парсеров — этап 7 |

### Localhost (разработка)

| Параметр | Значение |
|----------|----------|
| API | `http://localhost:18080` |
| БД | порт **5433** (не 5432 на хосте) |
| Flutter Web | порт **8080** |
| Запуск API | `.\scripts\start-local.ps1` |
| Запуск UI | `.\scripts\start-web.ps1` |

**Не занимаем порты 3000, 3001, 8000** — там другие приложения.

---

## Сводка: что уже есть в репозитории

| Компонент | Статус | Где |
|-----------|--------|-----|
| Docker Compose (postgres + api) | ✅ | `docker-compose.yml` |
| Схема БД: users, assets, transactions, portfolio_history, raw_data_lake | ✅ | `db/migrations/001_*.sql` |
| Категории активов | ✅ | `db/migrations/002_*.sql` |
| Health / db/health | ✅ | `backend/app/main.py` |
| Ingestion API + UniversalAdapter + дедупликация | ✅ | `backend/app/routers/ingest.py` |
| Web API: assets, budget, investments, dashboard, transactions | ✅ | `backend/app/routers/` |
| ИИ-прокси Polza AI (CORS) | ✅ | `backend/app/routers/ai_router.py` |
| Flutter Web: Активы, Бюджет, Инвестиции | ✅ | `frontend/lib/` |
| Макеты Stitch / Luminous | ✅ | `stitch_futuristic_neon_finance_interface/` |
| Скрипты миграций, smoke, деплой VPS | ✅ | `scripts/`, `vps door/` |
| Таблица `scenarios`, движок overlay | ✅ | `003_scenarios.sql`, `simulation_engine.py` |
| `scenario_id` в API и UI | ✅ | роутеры + `AppState` |
| ИИ-парсер текста → rules_payload | ✅ | `/api/v1/scenarios/parse` |
| Tampermonkey ВТБ + VtbAdapter + маппинг категорий | ✅ | `userscripts/`, этап 6 |
| Chrome-расширение, другие банки | ❌ | этап 6 |
| Деплой на VPS | ❌ | этап 7 |

---

## Этап 1: Фундамент на localhost (PostgreSQL + API) — ✅ ВЫПОЛНЕН

**Цель:** PostgreSQL + минимальный FastAPI, схема БД, скрипты проверки.

- [x] Docker Desktop, `docker compose up -d` (`postgres` + `api`)
- [x] `.env`: `FINANCE_API_PORT=18080`, `FINANCE_DB_PORT=5433`, `DATABASE_URL`
- [x] Миграции: `db/migrations/` + `scripts/apply_migrations.py`
- [x] Таблицы: `users`, `assets`, `transactions`, `portfolio_history`, `raw_data_lake`
- [x] Изоляция по `user_id` в коде API (без RLS)

**Тесты (Tester):**
- [x] `pytest` в `backend/`
- [x] `scripts/db_smoke_test.py` → OK
- [x] `GET /health`, `GET /db/health` → ok

---

## Этап 2: Ingestion API на localhost — ✅ ВЫПОЛНЕН

**Цель:** приём сырых данных, озеро, адаптеры, дедупликация (без банковских сайтов).

- [x] `POST /api/v1/ingest/sync`, Bearer (`INGEST_API_KEY`)
- [x] `raw_data_lake`, AdapterFactory (`universal`), upsert в `transactions`
- [ ] ИИ-категоризация транзакций — по мере готовности (не блокирует)

**Тесты (Tester):**
- [x] 401 без / с неверным токеном
- [x] 200 + запись в lake и transactions
- [x] Unit-тесты `UniversalAdapter`
- [x] Дедупликация по `user_id` + `external_id`

---

## Этап 3: Дизайн интерфейса — ✅ ВЫПОЛНЕН

- [x] Макеты (Stitch → `stitch_futuristic_neon_finance_interface/`)
- [x] Кликабельный прототип / навигация

**Тесты (Tester):**
- [x] Проход по основным экранам прототипа

---

## Этап 4: Браузерная версия на localhost — ✅ ВЫПОЛНЕН (часть A)

**Цель:** Flutter Web против локального API.

- [x] Flutter Web (`frontend/`), тема Luminous, `go_router`
- [x] HTTP-клиент → `http://localhost:18080` (`FINANCE_API_BASE_URL`)
- [x] Авторизация JWT **временно отключена** — сразу «Активы» (`DEV_USER_EMAIL`)
- [x] Разделы: **Активы**, **Бюджет** (30 дней), **Инвестиции**

**Тесты (Tester):**
- [x] Widget-тесты темы
- [x] `flutter build web`
- [x] pytest web API (`test_web_api.py`)

> **Вынос на VPS перенесён на этап 7** — после сценариев и парсеров.

---

## Этап 5: Динамические сценарии (Rolling Forecast) — ✅ ВЫПОЛНЕН

**Цель:** симуляция «Что если» через overlay `rules_payload` без дублирования таблиц.  
Спецификация: `architecture scenarios.txt`, модуль 5 в `Architecture.txt`.

### 5.1. База данных

- [x] Миграция `003_scenarios.sql`: таблица `scenarios` (`id`, `user_id`, `name`, `description`, `rules_payload` JSONB, `is_active`, `created_at`)
- [x] Индекс по `user_id`; уникальный partial index: один `is_active = true` на пользователя
- [x] Применено на localhost (через `docker compose exec postgres psql`)

### 5.2. ИИ-парсер правил (Backend)

- [x] Pydantic-схемы: `ScenarioRule`, `MacroShocks`, `UserActions` (`scenario_models.py`)
- [x] `POST /api/v1/scenarios/parse` — текст → JSON (Polza AI + эвристический fallback)
- [x] Валидация Pydantic; 422 при невалидном ответе LLM

*Частично есть:* прокси `POST /api/v1/ai/chat/completions` — **инфраструктура LLM готова**, парсер сценариев — **нет**.

### 5.3. Ядро симуляции (Backend)

- [x] Сервис `simulation_engine.py`: факт + база + overlay (`>=` текущий месяц)
- [x] Прошлые месяцы в `cashflow_forecast` — только факт из БД
- [x] Опциональный query `scenario_id` в assets/summary, budget, investments, dashboard
- [ ] Пересчёт ипотеки / амортизации — по мере появления данных в активах

### 5.4. CRUD и сравнение сценариев (Backend)

- [x] `GET/POST /api/v1/scenarios`, `GET/PATCH/DELETE /api/v1/scenarios/{id}`
- [x] `POST /api/v1/scenarios/{id}/summary` — дельта → 3 буллита (LLM / шаблон)
- [x] `GET /api/v1/scenarios/compare?ids=...` — KPI на 1 / 3 / 5 лет

### 5.5. Фронтенд (Flutter Web)

- [x] Отдельный раздел **«Сценарии»** в главном меню (`/scenarios`)
- [x] Внутри каждого сценария вкладки: **Активы**, **Бюджет**, **Финансовый рынок** (`ScenarioHubScreen`)
- [x] Отдельный раздел **«Сравнение»** (`/compare`) — таблица KPI на 1 / 3 / 5 лет
- [x] Основные разделы (Активы / Бюджет / Инвестиции) — **без** overlay сценария (базовые данные)
- [x] Модальное окно создания: текст → parse → ИИ-сводка → открытие сценария

### Критерий готовности этапа 5 (localhost)

1. Создан сценарий из текста («удвоить расходы с июня») → сохранён в БД.
2. Переключение сценария в UI меняет цифры на графиках / в сводках.
3. `compare` отдаёт матрицу для 2+ сценариев.
4. Прошлые месяцы на графике = факт из БД; будущее = база + overlay.

### Тесты (Tester) — обязательны перед закрытием этапа

- [x] `pytest`: 32 passed (CRUD, parse, simulation_engine, scenario_id)
- [x] `pytest`: эндпоинты с `scenario_id` vs без
- [x] `flutter test` — 1 passed
- [x] `flutter build web` — OK

---

## Этап 6: Парсеры банков (Tampermonkey + адаптеры) — ⏳ В РАБОТЕ

**Цель:** сбор данных с сайтов банков → Ingestion API → банковские адаптеры.

### ⚠️ НАПОМИНАНИЕ ВЛАДЕЛЬЦУ (перед VPS / продом)

> **Задайте свой `INGEST_API_KEY`** — не оставляйте `dev-ingest-key-change-me`:
> 1. Добавьте в `.env`: `INGEST_API_KEY=<ваш_секретный_ключ>`
> 2. Перезапустите API: `.\scripts\start-local.ps1`
> 3. В Tampermonkey (`userscripts/vtb_ingest.user.js`) замените `INGEST_API_KEY` на **тот же** ключ
>
> Пока ключа нет в `.env` — работает значение по умолчанию `dev-ingest-key-change-me` (только для localhost).

### Шаги разработки

- [x] Tampermonkey ВТБ: `userscripts/vtb_ingest.user.js` (Anti-Ban, аналитика + история)
- [x] Адаптер `VtbAdapter` + `POST /api/v1/ingest/vtb`
- [x] `bank_category_mapping` + API настроек маппинга
- [x] Flutter: «Настройки → Банки → маппинг категорий»
- [ ] **Владелец:** задать `INGEST_API_KEY` в `.env` и Tampermonkey (см. напоминание выше)
- [ ] Адаптер `TBankAdapter` (и др.)
- [ ] E2E на реальной странице ВТБ после проверки селекторов

*Уже есть:* ingest pipeline, `UniversalAdapter`. Chrome Extension — опционально позже.

### Тесты (Tester)

- [x] Unit-тесты `VtbAdapter` + ingest VTB
- [x] `scripts/test-vtb-scrape-logic.mjs` — логика парсинга DOM
- [ ] E2E: Tampermonkey → ingest → категории в «Настройках» на реальном ВТБ

---

## Этап 7: Вынос на VPS + безопасность — ⏳ ПОСЛЕ ЭТАПА 6

**Цель:** тот же стек на сервере; личная версия «в проде».

### Часть A — деплой

- [ ] VPS: Docker, каталог `/home/infinity/Finance` (`vps door/`)
- [ ] `.\scripts\DockerExport-ApiImage.ps1` → `dist\finapp-api.tar`
- [ ] `.\scripts\DockerScpBundleToVps.ps1`
- [ ] `.\scripts\DockerRemoteLoadAndUp.ps1` (`docker-compose.vps.yml`)
- [ ] Проверка: `http://<IP_VPS>:8000/health`, `/db/health`
- [ ] Flutter Web: `FINANCE_API_BASE_URL` на URL VPS (или сборка `flutter build web` с dart-define)

**Примечание:** Postgres на VPS **не** на хост-порт 5432; API на **8000**.

### Часть B — безопасность (после успешного деплоя)

- [ ] Сменить пароль PostgreSQL (не коммитить)
- [ ] Firewall: ограничить **8000** и **22** доверенными IP
- [ ] `GET /db/health` на VPS после смены пароля → ok

### Тесты (Tester)

- [ ] health / db/health с ноутбука на IP VPS
- [ ] smoke БД на сервере при необходимости
- [ ] Сценарии и ingest работают против VPS API

---

## Этап 8: Расширенная аналитика и ИИ-советник — ⏳ БУДУЩЕЕ

**Цель:** ребалансировка, цели инвестора, PDF-сканер, Telegram-бот — по модулям 1–4 в `Architecture.txt`.

- [ ] Cash Flow с прогнозом ликвидности (углубление)
- [ ] AI Smart Scanner (PDF)
- [ ] Agentic reallocation (рекомендации с учётом комиссий и налогов)
- [ ] Возврат полноценной JWT-авторизации при масштабировании

---

## Инструкции для оркестратора

| Правило | Описание |
|---------|----------|
| Порядок | Этапы 5 → 6 → 7; не начинать VPS до стабильных сценариев и парсеров |
| Localhost | Этапы 1–5 разрабатываются и тестируются на ноутбуке |
| Роли | architect → coder → tester; при сбоях — fixer |
| Отчёт | Результаты тестов; явно: localhost / VPS / что осталось |
| Готовность | **Без тестов этап не закрывать**; localhost отдавать только после проверки |
