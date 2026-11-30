import {
  AUTO_BACKUP_HISTORY_KEY,
  AUTO_BACKUP_INTERVAL_KEY,
  AUTO_BACKUP_LAST_KEY,
  USER_DATA_FLAG_KEY,
} from "../services/appBackup";
import { hasMeaningfulSyncData } from "../services/syncGuards";
import { PENDING_CLOUD_RESET_KEY } from "../services/cloudSync";

export const DEMO_WIPE_VERSION_KEY = "finance-demo-wipe-version";
export const CURRENT_DEMO_WIPE_VERSION = "1";

/** Настройки, которые не трогаем при очистке демо */
const PRESERVE_KEYS = new Set([
  DEMO_WIPE_VERSION_KEY,
  PENDING_CLOUD_RESET_KEY,
  "finance-ai-api-key",
  "finance-ai-api-base",
  "finance-ai-upstream-url",
  "finance-ai-model",
  "finance-ai-table-prompt",
  "finance-comparison-period",
  "finance-show-metric-hints",
  "finance-year-financial-params",
  AUTO_BACKUP_INTERVAL_KEY,
]);

/**
 * Однократно удаляет демо-данные из localStorage (если они были).
 * На пустом новом браузере — только помечает версию, без «сброса на сервер».
 */
export function applyDemoDataWipeIfNeeded(): void {
  try {
    if (localStorage.getItem(DEMO_WIPE_VERSION_KEY) === CURRENT_DEMO_WIPE_VERSION) return;

    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith("finance-") && !PRESERVE_KEYS.has(key)) {
        toRemove.push(key);
      }
    }
    // Versions predating the marker may already contain an owner budget. Unknown
    // saved data must survive startup so the narrow budget migration can inspect it.
    const saved = Object.fromEntries(toRemove.map(key=>[key,localStorage.getItem(key) ?? ""]));
    if (hasMeaningfulSyncData(saved)) {
      localStorage.setItem(DEMO_WIPE_VERSION_KEY, CURRENT_DEMO_WIPE_VERSION);
      localStorage.setItem(USER_DATA_FLAG_KEY, "1");
      return;
    }
    for (const key of toRemove) {
      localStorage.removeItem(key);
    }

    localStorage.setItem(DEMO_WIPE_VERSION_KEY, CURRENT_DEMO_WIPE_VERSION);
    localStorage.setItem(USER_DATA_FLAG_KEY, "1");
    if (toRemove.length > 0) {
      localStorage.setItem(PENDING_CLOUD_RESET_KEY, "1");
      localStorage.removeItem(AUTO_BACKUP_LAST_KEY);
      localStorage.removeItem(AUTO_BACKUP_HISTORY_KEY);
    }
  } catch {
    /* ignore */
  }
}
