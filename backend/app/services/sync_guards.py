"""Защита от обнуления данных при синхронизации (как в Sputnik)."""

from __future__ import annotations

import json

FINANCE_PREFIX = "finance-"

SYNC_METADATA_KEYS = frozenset(
    {
        "finance-cloud-sync-at",
        "finance-pending-cloud-reset",
        "finance-demo-wipe-version",
        "finance-user-data-initialized",
        "finance-sync-has-pulled-once",
        "finance-sync-last-push-at",
        "finance-ai-api-key",
        "finance-ai-api-base",
        "finance-ai-upstream-url",
        "finance-ai-model",
        "finance-ai-table-prompt",
        "finance-comparison-period",
        "finance-show-metric-hints",
        "finance-year-financial-params",
        "finance-auto-backup-interval",
        "finance-auto-backup-last",
        "finance-auto-backup-history",
    }
)


def is_nonempty_sync_value(value: str) -> bool:
    trimmed = value.strip()
    if not trimmed or trimmed == "null":
        return False
    if trimmed in ("[]", "{}"):
        return False
    try:
        parsed = json.loads(trimmed)
    except json.JSONDecodeError:
        return len(trimmed) > 0
    if parsed is None:
        return False
    if isinstance(parsed, list):
        return len(parsed) > 0
    if isinstance(parsed, dict):
        return len(parsed) > 0
    if isinstance(parsed, str):
        return len(parsed) > 0
    if isinstance(parsed, (int, float)):
        return True
    return bool(parsed)


def has_meaningful_keys(keys: dict[str, str]) -> bool:
    for key, value in keys.items():
        if not isinstance(key, str) or not key.startswith(FINANCE_PREFIX):
            continue
        if key in SYNC_METADATA_KEYS:
            continue
        if isinstance(value, str) and is_nonempty_sync_value(value):
            return True
    return False


def find_destructive_key_clears(
    existing: dict[str, str],
    incoming: dict[str, str],
) -> list[str]:
    cleared: list[str] = []
    for key, incoming_val in incoming.items():
        if not key.startswith(FINANCE_PREFIX) or key in SYNC_METADATA_KEYS:
            continue
        existing_val = existing.get(key)
        if (
            existing_val
            and is_nonempty_sync_value(existing_val)
            and not is_nonempty_sync_value(incoming_val)
        ):
            cleared.append(key)
    return cleared
