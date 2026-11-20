from app.adapters.base import BaseAdapter
from app.adapters.universal import UniversalAdapter
from app.adapters.vtb_adapter import VtbAdapter


class AdapterFactory:
    _adapters: dict[str, BaseAdapter] = {
        "universal": UniversalAdapter(),
        "generic": UniversalAdapter(),
        "vtb": VtbAdapter(),
        "vtb_online": VtbAdapter(),
    }

    @classmethod
    def get_adapter(cls, source: str) -> BaseAdapter:
        adapter = cls._adapters.get(source)
        if not adapter:
            raise ValueError(f"Unknown source: {source}")
        return adapter
