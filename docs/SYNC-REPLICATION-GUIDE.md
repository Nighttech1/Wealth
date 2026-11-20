# Инструкция: как скопировать синхронизацию Sputnik в другое приложение

> **Для кого:** AI-агент или разработчик, который переносит архитектуру синхронизации из проекта Sputnik в другое приложение.
>
> **Зачем:** В другом приложении при заходе с рабочего компьютера (фаервол, корпоративная сеть) данные обнуляются. В Sputnik этого не происходит — потому что там реализована **многоуровневая защита от затирания данных** и правильная схема «локальная БД + облако».

---

## 1. Суть проблемы и почему Sputnik работает лучше

### Типичная ошибка (из-за которой данные «обнуляются»)

1. Приложение при старте делает запрос к серверу.
2. Сервер по какой-то причине возвращает **пустой ответ** (ошибка сети, прокси обрезал ответ, контейнер без тома БД, неверный API-ключ → пустой JSON, и т.д.).
3. Клиент **без проверки** перезаписывает локальные данные этим пустым ответом.
4. Пользователь видит пустое приложение.

### Что делает Sputnik иначе

| Уровень | Защита |
|---------|--------|
| **Клиент (pull)** | Если сервер вернул пустые данные, а локально данные есть → **отказ**, локальные данные сохраняются |
| **Клиент (push)** | Нельзя отправить на сервер, пока хотя бы раз не был успешный pull (`sync_has_pulled_once`) |
| **Клиент (push)** | Не отправляет пустой дамп, если нет смысловых данных |
| **Сервер (PUT)** | Отклоняет пустой push, если на сервере уже есть данные → HTTP **409** |
| **Сервер (PUT)** | Отклоняет попытку перезаписать непустой раздел пустым массивом → HTTP **409** |
| **Инфраструктура** | HTTPS на одном домене, nginx с большим лимитом тела, постоянные Docker-тома для БД |

**Главный принцип:** локальная база — источник правды для пользователя; сервер — резервная копия. Пустой ответ сервера **никогда** не должен затирать непустые локальные данные.

---

## 2. Архитектура Sputnik (что копировать)

```
┌─────────────────────────────────────────────────────────────┐
│  КЛИЕНТ (Flutter / Web / Desktop)                           │
│                                                             │
│  UI → Репозитории → Локальная SQLite/IndexedDB              │
│         sync_data: key → JSON value                         │
│                                                             │
│  SyncService:                                               │
│    pull()  — GET /api/sync  → сохранить локально            │
│    push()  — PUT /api/sync  ← отправить локальный дамп      │
│    pullOnStart() — один pull при старте                     │
└──────────────────────────┬──────────────────────────────────┘
                           │ HTTPS (один домен)
                           │ Header: x-api-password
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  СЕРВЕР (Node.js + Express)                                 │
│                                                             │
│  GET  /health        — проверка доступности                 │
│  GET  /api/sync      — отдать полный дамп                   │
│  PUT  /api/sync      — принять дамп + защита от обнуления   │
│                                                             │
│  SQLite: sputnik_data.db                                    │
│  Таблица sync_data (key, value, updated_at)                 │
└─────────────────────────────────────────────────────────────┘
```

### Ключи данных (пример из Sputnik — адаптируй под своё приложение)

| key | Тип JSON | Содержимое |
|-----|----------|------------|
| `spheres` | Array | Сферы жизни |
| `habits` | Array | Привычки |
| `dreams` | Array | Мечты |
| `milestones` | Object | Вехи |
| `settings` | Object | Настройки + метаданные синхронизации |
| `section_backgrounds` | Object | Фоны разделов |

> В своём приложении замени ключи на свои сущности, но **схему хранения (key-value JSON в SQLite) оставь такой же**.

---

## 3. Схема базы данных (одинаковая на клиенте и сервере)

```sql
CREATE TABLE IF NOT EXISTS sync_data (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,          -- JSON-строка
  updated_at INTEGER DEFAULT (strftime('%s', 'now') * 1000)
);
```

**Правило:** клиент и сервер используют **одинаковую** таблицу и одинаковые ключи. Это упрощает full-dump синхронизацию.

---

## 4. API-контракт (минимум для работы)

### GET /health

Без авторизации. Клиент проверяет доступность сервера перед sync.

```json
{ "status": "ok" }
```

### GET /api/sync

**Заголовок:** `x-api-password: <секрет>`

**Ответ 200:**
```json
{
  "success": true,
  "spheres": [],
  "habits": [],
  "dreams": [],
  "milestones": {},
  "settings": {},
  "section_backgrounds": {}
}
```

### PUT /api/sync

**Заголовки:**
- `x-api-password: <секрет>`
- `Content-Type: application/json`
- `x-client-has-pulled: 1` (опционально, для будущего)

**Тело:** те же ключи, что в GET. Можно отправлять частично — сервер мержит.

**Ответы:**
- `200` — успех
- `401` — неверный пароль
- `409` — защита от обнуления сработала (данные на сервере **не** затёрты)

---

## 5. Серверная часть — что реализовать

### 5.1. Файлы-образцы в Sputnik

| Файл | Назначение |
|------|------------|
| `Sputnik шаблон html/backend/sync-service.js` | CRUD для SQLite sync_data |
| `Sputnik шаблон html/backend/server.js` (строки ~360–446) | Маршруты GET/PUT /api/sync + защита |
| `Sputnik шаблон html/backend/auth-middleware.js` | Проверка x-api-password |

### 5.2. sync-service.js — логика хранения

```javascript
// getFullDump() — читает все ключи из sync_data, парсит JSON
// saveFullDump(dump) — INSERT OR REPLACE для каждого ключа
```

Ключевые методы:
- `getFullDump()` → объект со всеми секциями
- `saveFullDump(dump)` → сохраняет только переданные ключи

### 5.3. PUT /api/sync — ОБЯЗАТЕЛЬНАЯ защита от обнуления

Скопируй эту логику **дословно по смыслу**:

```javascript
// 1. Загрузить текущий дамп с сервера
const currentDump = syncService.getFullDump();

// 2. Проверить: есть ли данные на сервере?
const currentHasData =
  (currentDump.spheres?.length > 0) ||
  (currentDump.habits?.length > 0) ||
  (currentDump.dreams?.length > 0) ||
  (Object.keys(currentDump.milestones || {}).length > 0);

// 3. Проверить: есть ли данные во входящем запросе?
const incomingHasData = /* аналогично для req.body */;

// 4. Если на сервере есть данные, а входящий дамп пустой → 409
if (currentHasData && !incomingHasData && !forceEmptySync) {
  return res.status(409).json({
    success: false,
    error: 'Защита от затирания данных',
    message: 'Отклонено: входящий дамп пустой, на сервере есть данные.'
  });
}

// 5. Проверить каждый раздел: нельзя перезаписать непустой раздел пустым
// spheres: было 5 элементов → стало 0 → 409
const destructiveSections = /* разделы где currentLen > 0 && incomingLen === 0 */;
if (destructiveSections.length > 0 && !forceEmptySync) {
  return res.status(409).json({ ... });
}

// 6. Мерж: начать с currentDump, перезаписать только переданные ключи
// settings: shallow merge { ...current, ...incoming }
```

**Escape hatch** (только для явного сброса пользователем):
- Заголовок `x-force-empty-sync: 1` или поле `forceEmptySync: true` в теле

### 5.4. Авторизация

Простой shared secret через заголовок `x-api-password`. Без JWT, без сессий.

```javascript
// auth-middleware.js
const providedPassword = req.headers['x-api-password'];
if (providedPassword === process.env.API_PASSWORD) next();
else res.status(401).json({ error: 'Неверный пароль API' });
```

Если `API_PASSWORD` не задан — API открыт (для dev).

### 5.5. Лимиты и CORS

```javascript
app.use(express.json({ limit: '200mb' }));  // для больших payload (картинки base64)
app.use(cors({
  origin: '*',
  allowedHeaders: ['Content-Type', 'x-api-password', 'x-client-has-pulled']
}));
app.set('trust proxy', true);  // за nginx
```

---

## 6. Клиентская часть — что реализовать

### 6.1. Файлы-образцы в Sputnik

| Файл | Назначение |
|------|------------|
| `sputnik_flutter/lib/services/sync_service.dart` | pull/push, защита, статусы |
| `sputnik_flutter/lib/database/app_database.dart` | Локальная SQLite (Drift) |
| `sputnik_flutter/lib/repositories/sputnik_repository.dart` | loadAll/saveAll |
| `sputnik_flutter/lib/app_providers.dart` | Инициализация + pullOnStart() |
| `sputnik_flutter/lib/widgets/sync_indicator.dart` | UI кнопок pull/push |

### 6.2. Локальное хранилище — offline-first

**Правило:** все изменения пользователя **сначала** пишутся в локальную БД. Синхронизация с сервером — отдельный шаг.

| Платформа | Хранилище |
|-----------|-----------|
| Web | IndexedDB через Drift WASM (`connection_web.dart`) |
| Desktop/Mobile | SQLite файл на диске (`connection_native.dart`) |

### 6.3. pull() — загрузка с сервера

Алгоритм (скопируй логику из `sync_service.dart`):

```
1. Если уже идёт sync → выход
2. GET /api/sync с x-api-password (таймаут 30 сек)
3. Распарсить JSON
4. ★ ЗАЩИТА: если сервер пустой, а локально есть данные → ОШИБКА, НЕ перезаписывать
5. Смержить settings (сохранить локальные ключи, которых нет на сервере)
6. saveFullDump() в локальную БД
7. Установить sync_has_pulled_once = true
8. Уведомить UI (Stream/Notifier) → экраны перезагружают данные
```

**Критический код (адаптируй под свои сущности):**

```dart
final serverPayloadEmpty = data.spheres.isEmpty &&
    data.habits.isEmpty &&
    data.dreams.isEmpty &&
    data.milestones.isEmpty;

final localHasData = localAll.spheres.isNotEmpty ||
    localAll.habits.isNotEmpty ||
    localAll.dreams.isNotEmpty ||
    localAll.milestones.isNotEmpty;

if (serverPayloadEmpty && localHasData) {
  // ОШИБКА — локальные данные НЕ трогаем!
  setStatus(error, 'Сервер вернул пустые данные. Локальные данные сохранены.');
  return false;
}
```

### 6.4. push() — отправка на сервер

Алгоритм:

```
1. Если уже идёт sync → выход
2. ★ Проверить sync_has_pulled_once — если false → ОШИБКА «Сначала pull»
3. Собрать полный локальный дамп (full dump, не delta)
4. ★ Если нет смысловых данных → успех без запроса
5. PUT /api/sync (таймаут 120 сек)
6. При 409 → показать ошибку пользователю
7. При успехе → sync_last_push_at = now
```

**Критический код:**

```dart
final hasPulledOnce = await settingsRepo.get<bool>('sync_has_pulled_once') ?? false;
if (!hasPulledOnce) {
  setStatus(error, 'Сначала выполните pull (иконка облака), затем push.');
  return false;
}
```

### 6.5. pullOnStart() — один pull при старте

```dart
// app_providers.dart — после инициализации БД:
syncService.pullOnStart();  // fire-and-forget, не блокирует UI
```

**Важно:** auto-sync при восстановлении сети **отключён** намеренно. Синхронизация только:
- один раз при старте (pull)
- по кнопкам пользователя (pull/push)

Это предотвращает случайное затирание при нестабильной сети.

### 6.6. UI — кнопки синхронизации

Минимум:
- **Облако** (pull) — загрузить с сервера
- **Стрелка вверх** (push) — отправить на сервер
- Индикатор статуса: idle / syncing / success / error / offline
- При ошибке push — кнопка «Повторить»

Экраны подписываются на `pullStatusStream` и перезагружают данные при `SyncStatus.success`.

---

## 7. Сеть, фаервол и корпоративные прокси

### Почему с рабочего компьютера данные могут обнуляться

| Причина | Что происходит | Как Sputnik защищается |
|---------|----------------|------------------------|
| HTTPS-сайт, HTTP API | Браузер блокирует mixed content | API на **том же домене** по HTTPS |
| Прокси обрезает большой ответ | Клиент получает `{}` или ошибку | Anti-zero guard на pull |
| Фаервол блокирует PUT | Push не проходит, но локальные данные целы | Offline-first: данные в локальной БД |
| Таймаут | Запрос обрывается | Таймауты 30s pull / 120s push + понятные ошибки |
| Неверный API-ключ → 401 | Запрос отклонён | Не перезаписывает локальные данные |
| Сервер без тома БД → пустой GET | Pull получает пустоту | **Anti-zero guard** — локальные данные сохранены |

### Обязательные настройки инфраструктуры

1. **Один домен для фронтенда и API:**
   ```
   https://your-app.example.com/        → статика
   https://your-app.example.com/api/sync → бэкенд (nginx proxy)
   https://your-app.example.com/health   → health check
   ```

2. **nginx** (`scripts/nginx-sputnik.conf` — образец):
   ```nginx
   client_max_body_size 200M;
   location /api/ {
       proxy_pass http://127.0.0.1:83;
       proxy_connect_timeout 120s;
       proxy_send_timeout 120s;
       proxy_read_timeout 120s;
   }
   ```

3. **Docker — ОБЯЗАТЕЛЬНЫЕ тома:**
   ```bash
   docker run -d \
     -v /var/lib/yourapp/data.db:/app/data.db \
     --env-file .env \
     your-backend-image
   ```
   **Без тома БД** при пересоздании контейнера сервер вернёт пустые данные → если нет anti-zero guard, клиент затрёт локальные данные.

4. **Переменные окружения (.env):**
   ```
   PORT=83
   API_PASSWORD=<секрет>
   APP_DB_PATH=/app/data.db
   ```

---

## 8. Стратегия конфликтов (важно понимать)

Sputnik использует **full-dump replace**, а не поэлементный merge:

| Направление | Стратегия |
|-------------|-----------|
| Pull | Полная замена локальной БД данными с сервера (с anti-zero guard) |
| Push | Полная замена секций на сервере (с anti-zero guard) |
| Settings | Shallow merge: `{ ...server, ...local }` |
| Мультиустройство | **Последний push побеждает** (per section) |

**Нет** entity-level last-write-wins по `updatedAt`. Поле `updated_at` есть только на уровне ключа (`spheres`, `habits`, ...), не на уровне отдельных записей.

**Рекомендация для пользователя:** перед работой на новом устройстве — pull; после изменений — push.

---

## 9. Метаданные синхронизации (хранить в settings)

| Ключ | Тип | Назначение |
|------|-----|------------|
| `sync_has_pulled_once` | bool | Блокирует push до первого успешного pull |
| `sync_last_push_at` | int (timestamp ms) | Когда последний раз успешно отправили |

---

## 10. Чеклист для агента — пошаговая реализация

### Фаза A: Сервер

- [ ] Создать SQLite БД с таблицей `sync_data`
- [ ] Реализовать `getFullDump()` / `saveFullDump()`
- [ ] Добавить `GET /health`
- [ ] Добавить `GET /api/sync` с auth middleware
- [ ] Добавить `PUT /api/sync` с **anti-zero guards** (409)
- [ ] Настроить CORS, лимит 200MB, trust proxy
- [ ] Настроить nginx: HTTPS, proxy /api/, client_max_body_size 200M
- [ ] Docker с **постоянным томом** для БД
- [ ] Настроить `API_PASSWORD` в .env

### Фаза B: Клиент — хранилище

- [ ] Локальная SQLite/IndexedDB с таблицей `sync_data` (та же схема)
- [ ] Репозиторий: `loadAll()` / `saveAll()`
- [ ] Все CRUD-операции UI пишут **сначала в локальную БД**

### Фаза C: Клиент — синхронизация

- [ ] `SyncService` с `pull()`, `push()`, `pullOnStart()`, `isOnline`
- [ ] **Anti-zero guard на pull** (сервер пустой + локально есть → ошибка)
- [ ] **Gate на push** (`sync_has_pulled_once`)
- [ ] **Skip empty push** (нет смысловых данных → не отправлять)
- [ ] Streams/Notifiers для статуса sync
- [ ] UI: кнопки pull/push + индикатор статуса
- [ ] Экраны перезагружают данные после успешного pull

### Фаза D: Инициализация

- [ ] При старте: БД → репозитории → SyncService → `pullOnStart()`
- [ ] **НЕ** делать auto-sync при reconnect (только ручные кнопки + pullOnStart)

### Фаза E: Тестирование

- [ ] Новое устройство: pull загружает данные с сервера
- [ ] Офлайн: приложение работает, данные в локальной БД
- [ ] Сервер вернул пустой GET при наличии локальных данных → **данные сохранены**, ошибка показана
- [ ] Push без prior pull → **отклонён**
- [ ] Пустой push при данных на сервере → **409**, сервер не затёрт
- [ ] Push непустых данных → pull на другом устройстве → данные совпадают
- [ ] Заход с фаерволом: если API недоступен → локальные данные на месте
- [ ] Пересоздание Docker-контейнера с томом → данные на сервере сохранены

---

## 11. Типичные ошибки при переносе (НЕ ДЕЛАТЬ)

| Ошибка | Последствие |
|--------|-------------|
| Pull при старте без anti-zero guard | Пустой ответ сервера затирает локальные данные |
| Push без gate `sync_has_pulled_once` | Новое устройство отправляет пустоту на сервер |
| Сервер без anti-zero на PUT | Пустой push затирает серверные данные |
| API на другом домене/порте без HTTPS | Mixed content, блокировка фаерволом |
| Docker без тома БД | Пересоздание контейнера = потеря данных |
| Auto-sync при каждом reconnect | Нестабильная сеть → случайные pull/push |
| Хранение данных только в localStorage без SQLite | localStorage может быть очищен браузером/политиками |
| Перезапись локальных данных при ошибке сети | Пользователь теряет всё |

---

## 12. Восстановление после потери данных

Если данные всё же потеряны (как было в Sputnik — см. `планы/инцидент-потеря-данных-при-pull.md`):

1. **Бэкап** — восстановить из резервной копии
2. **Другое устройство** — если там не делали pull после инцидента → push с того устройства
3. **Ручное** — заново создать данные

Профилактика:
- Ежедневный бэкап БД на сервере
- Локальный экспорт (ZIP/JSON) в приложении
- Anti-zero guards на клиенте и сервере

---

## 13. Справочник исходников Sputnik

Полный рабочий код для копирования:

```
Sputnik/
├── sputnik_flutter/lib/
│   ├── services/sync_service.dart          ← ГЛАВНЫЙ файл клиентской sync
│   ├── database/app_database.dart          ← Локальная SQLite схема
│   ├── repositories/sputnik_repository.dart ← loadAll/saveAll
│   ├── app_providers.dart                  ← pullOnStart() при инициализации
│   └── widgets/sync_indicator.dart         ← UI pull/push
├── Sputnik шаблон html/backend/
│   ├── sync-service.js                     ← Серверная SQLite
│   ├── server.js                           ← GET/PUT /api/sync + guards
│   └── auth-middleware.js                  ← x-api-password
├── scripts/
│   ├── nginx-sputnik.conf                  ← nginx конфиг
│   └── setup-sputnik-server-secure.sh      ← Docker с томами
└── планы/
    └── инцидент-потеря-данных-при-pull.md  ← Postmortem: почему нужны guards
```

---

## 14. Краткая формула успеха

```
Offline-first локальная БД
+ pull с anti-zero guard
+ push только после pull
+ server PUT с anti-zero guard (409)
+ HTTPS same-origin API
+ Docker volume для БД
+ ручные кнопки sync (не auto-sync на reconnect)
= данные не обнуляются даже за фаерволом
```

---

*Документ создан на основе архитектуры проекта Sputnik (июнь 2026). При переносе адаптируй названия сущностей и ключей под своё приложение, но сохрани все защитные механизмы.*
