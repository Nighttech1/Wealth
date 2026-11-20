from abc import ABC, abstractmethod
from typing import Any

from app.models import TransactionModel


class BaseAdapter(ABC):
    @abstractmethod
    def normalize(self, raw_data: dict[str, Any]) -> list[TransactionModel]:
        pass
