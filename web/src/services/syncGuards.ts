/** Ключи настроек/UI — не считаются «финансовыми данными» для anti-zero guard. */
export const SYNC_METADATA_KEYS = new Set([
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
]);

export function isNonemptySyncValue(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "null") return false;
  if (trimmed === "[]" || trimmed === "{}") return false;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed === null) return false;
    if (Array.isArray(parsed)) return parsed.length > 0;
    if (typeof parsed === "object") return Object.keys(parsed).length > 0;
    if (typeof parsed === "string") return parsed.length > 0;
    if (typeof parsed === "number") return Number.isFinite(parsed);
    return Boolean(parsed);
  } catch {
    return trimmed.length > 0;
  }
}

/** Есть ли в снимке хотя бы одни реальные данные (не пустые JSON и не метаданные). */
export function hasMeaningfulSyncData(keys: Record<string, string>): boolean {
  for (const [key, value] of Object.entries(keys)) {
    if (!key.startsWith("finance-") || SYNC_METADATA_KEYS.has(key)) continue;
    if (isNonemptySyncValue(value)) return true;
  }
  return false;
}

/** Ключи, которые будут затёрты пустым значением (только если ключ явно передан). */
export function findDestructiveKeyClears(
  existing: Record<string, string>,
  incoming: Record<string, string>,
): string[] {
  const cleared: string[] = [];
  for (const [key, incomingVal] of Object.entries(incoming)) {
    if (!key.startsWith("finance-") || SYNC_METADATA_KEYS.has(key)) continue;
    const existingVal = existing[key];
    if (existingVal && isNonemptySyncValue(existingVal) && !isNonemptySyncValue(incomingVal)) {
      cleared.push(key);
    }
  }
  return cleared;
}
