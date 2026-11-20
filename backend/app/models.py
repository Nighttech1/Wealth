from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class IngestionPayload(BaseModel):
    source: str
    user_id: UUID
    raw_data: dict[str, Any]
    timestamp: datetime | None = None
    date_range: dict[str, str] | None = None


class TransactionModel(BaseModel):
    external_id: str
    amount: float
    currency: str = "RUB"
    category: str | None = None
    occurred_at: datetime
    account_id: str | None = None


class IngestResponse(BaseModel):
    status: str
    raw_lake_id: UUID | None = None
    processed: int = 0
    inserted: int = 0
    parsing_request_id: UUID | None = None
    message: str | None = None
