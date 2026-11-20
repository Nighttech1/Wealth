import { FINANCE_API_BASE } from "../config/aiConfig";

/**
 * URL синхронизации. В production сначала /data-sync/ — часть фаерволов блокирует только /api/.
 */
export function syncStateUrlCandidates(): string[] {
  const base = FINANCE_API_BASE.replace(/\/$/, "");
  const standard = `${base}/api/v1/sync/state`;
  if (import.meta.env.PROD) {
    return [`${base}/data-sync/state`, standard];
  }
  return [standard];
}
