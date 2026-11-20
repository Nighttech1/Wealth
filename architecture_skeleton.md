# Архитектура и Базовый Скелет Пайплайна Данных

В этом документе представлен базовый скелет кода для реализации архитектуры сбора финансовых данных через Chrome-расширение и обработки через FastAPI с использованием паттерна "Адаптеры".

**Связанные документы:** общий blueprint — `Architecture.txt`; модуль сценариев «Что если» — `architecture scenarios.txt`; порядок этапов — `development_plan.md` (сначала сценарии → парсеры → VPS).

## 1. Транспортный слой и Ядро обработки: Ingestion API (FastAPI)

### `models.py` - Базовые модели данных
```python
from datetime import datetime
from typing import Dict, Any, Optional
from pydantic import BaseModel, Field

# Конверт, который приходит от Chrome-расширения (Payload)
class IngestionPayload(BaseModel):
    source: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    date_range: Optional[Dict[str, str]] = None
    raw_data: Dict[str, Any]

# Единая модель транзакции внутри нашей системы (Unified Model)
class TransactionModel(BaseModel):
    id: str
    amount: float
    currency: str
    category: str
    date: datetime
    account_id: str
```

### `adapters.py` - Паттерн "Адаптеры"
```python
from abc import ABC, abstractmethod
from typing import List, Dict, Any
from models import TransactionModel

class BaseAdapter(ABC):
    @abstractmethod
    def normalize(self, raw_data: Dict[str, Any]) -> List[TransactionModel]:
        pass

# Domain Scripts - Адаптер для Т-Банка
class TBankAdapter(BaseAdapter):
    def normalize(self, raw_data: Dict[str, Any]) -> List[TransactionModel]:
        normalized = []
        for item in raw_data.get("operations", []):
            transaction = TransactionModel(
                id=str(item.get("id")),
                amount=item.get("amount", {}).get("value", 0.0),
                currency=item.get("amount", {}).get("currency", {"name": "RUB"}).get("name"),
                category=item.get("category", {}).get("name", "Other"),
                date=item.get("operationTime"),
                account_id=item.get("account", "")
            )
            normalized.append(transaction)
        return normalized

# Domain Scripts - Адаптер для ЗПИФ
class ZpifAdapter(BaseAdapter):
    def normalize(self, raw_data: Dict[str, Any]) -> List[TransactionModel]:
        # Специфичная логика для ЗПИФов
        return []

# Фабрика адаптеров
class AdapterFactory:
    _adapters = {
        "tbank_debit": TBankAdapter(),
        "zpif_platform": ZpifAdapter(),
    }

    @classmethod
    def get_adapter(cls, source: str) -> BaseAdapter:
        adapter = cls._adapters.get(source)
        if not adapter:
            raise ValueError(f"Unknown source: {source}")
        return adapter
```

### `main.py` - Ingestion API Webhook
```python
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from models import IngestionPayload
from adapters import AdapterFactory

app = FastAPI(title="Finance Ingestion API")
security = HTTPBearer()

# Секретный ключ (Bearer Token)
SECRET_API_KEY = "your-secret-token"

def verify_token(credentials: HTTPAuthorizationCredentials = Depends(security)):
    if credentials.credentials != SECRET_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token",
        )
    return credentials.credentials

@app.post("/api/v1/ingest/sync")
async def ingest_sync(payload: IngestionPayload, token: str = Depends(verify_token)):
    # 1. Raw Data Storage: Сохранение сырых данных (Озеро сырых данных)
    # db.save_raw_payload(payload.dict())
    print(f"[{payload.timestamp}] Сохранен raw_data от {payload.source}")
    
    try:
        # 2. Передача данных в Фабрику Адаптеров
        adapter = AdapterFactory.get_adapter(payload.source)
        
        # 3. Нормализация (превращение в Единую модель)
        normalized_data = adapter.normalize(payload.raw_data)
        
        # 4. Сохранение в основные таблицы бэкенда (с защитой от дубликатов)
        # db.save_transactions(normalized_data)
        print(f"Успешно нормализовано {len(normalized_data)} записей.")
        
        return {"status": "success", "processed": len(normalized_data)}
        
    except ValueError as e:
        return {"status": "error", "message": str(e)}
```

---

## 2. Клиентская часть: Браузерное расширение (Data Scraper)

### `manifest.json`
```json
{
  "manifest_version": 3,
  "name": "Finance Data Scraper",
  "version": "1.0",
  "description": "Универсальное расширение-сборщик финансовых данных",
  "permissions": [
    "storage",
    "activeTab",
    "scripting"
  ],
  "host_permissions": [
    "http://localhost:8000/*",
    "https://your-backend.com/*"
  ],
  "background": {
    "service_worker": "background.js"
  },
  "action": {
    "default_popup": "popup.html",
    "default_title": "Scrape Data"
  },
  "content_scripts": [
    {
      "matches": ["*://*.tbank.ru/*"],
      "js": ["tbank.js"]
    },
    {
      "matches": ["*://*.zpif-platform.ru/*"],
      "js": ["zpif_platform.js"]
    }
  ]
}
```

### `background.js` - Отправщик (Sender)
```javascript
// Слушаем сообщения от content-скриптов (Domain Scripts)
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "SEND_PAYLOAD") {
        sendToIngestionAPI(request.payload)
            .then(res => sendResponse({ success: true, data: res }))
            .catch(err => sendResponse({ success: false, error: err.message }));
        
        // Возвращаем true для асинхронного sendResponse
        return true; 
    }
});

async function sendToIngestionAPI(payload) {
    const API_URL = "http://localhost:8000/api/v1/ingest/sync";
    const API_KEY = "your-secret-token"; // Секретный ключ (Bearer Token)

    const response = await fetch(API_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${API_KEY}`
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        throw new Error(`Server error: ${response.status}`);
    }
    return await response.json();
}
```

### Пример Domain Script: `tbank.js`
```javascript
// Router-логика уже частично решена в manifest.json (matches)
// Но здесь мы можем дополнительно проверять URL

function scrapeData() {
    // Тут логика извлечения сырого JSON со страницы Т-Банка
    const rawData = {
        operations: [
            { id: "tx_123", amount: { value: -1500 }, category: { name: "Продукты" } }
        ]
    };

    const payload = {
        source: "tbank_debit",
        timestamp: new Date().toISOString(),
        raw_data: rawData
    };

    // Отправщик (Sender)
    chrome.runtime.sendMessage({ action: "SEND_PAYLOAD", payload: payload }, (res) => {
        if (res && res.success) {
            console.log("Данные успешно отправлены в Ingestion API!");
        } else {
            console.error("Ошибка Ingestion API:", res?.error);
        }
    });
}

// Запускаем сбор
scrapeData();
```

---

## 3. Модуль сценариев: Rolling Forecast (Overlay)

Спецификация: `architecture scenarios.txt`. Статус в коде: **не реализовано** (этап 5 в `development_plan.md`).

### `003_scenarios.sql` — таблица сценариев

```sql
CREATE TABLE IF NOT EXISTS public.scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  rules_payload jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scenarios_user_id_idx ON public.scenarios (user_id);
```

### `simulation_engine.py` — три блока данных

```python
from datetime import date
from typing import Any

def build_timeline(
    facts: list[dict],      # прошлое: occurred_at < start_of_current_month
    baseline: list[dict],  # будущее без шоков
    rules_payload: list[dict],  # overlay только для дат >= today()
    as_of: date,
) -> list[dict]:
    """Склеивает факт + базу + overlay; прошлые гипотезы заменяются фактом при смене месяца."""
    ...
```

### API — опциональный `scenario_id`

```python
@router.get("/summary")
def assets_summary(scenario_id: UUID | None = None) -> AssetsSummaryOut:
    base = load_facts_and_baseline(user_id)
    if scenario_id:
        rules = load_rules_payload(user_id, scenario_id)
        base = apply_overlay(base, rules, min_date=date.today())
    return base
```

### Flutter — `currentScenarioId` в запросах

```dart
// AppState
String? currentScenarioId;

// ApiClient
Uri.parse('${ApiConfig.baseUrl}/api/v1/budget?scenario_id=$id');
```