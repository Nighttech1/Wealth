import { FINANCE_API_BASE } from "../config/aiConfig";

export type AutoBackupInterval = "off" | "daily" | "weekly";

export const AUTO_BACKUP_INTERVAL_KEY = "finance-auto-backup-interval";
export const AUTO_BACKUP_LAST_KEY = "finance-auto-backup-last";
export const AUTO_BACKUP_HISTORY_KEY = "finance-auto-backup-history";
export const USER_DATA_FLAG_KEY = "finance-user-data-initialized";

const BACKUP_PREFIX = "finance-";
const MAX_AUTO_SNAPSHOTS = 5;

export interface AppBackupBundle {
  version: 1;
  exportedAt: string;
  localStorage: Record<string, string>;
  database?: Record<string, unknown> | null;
}

export function markUserDataInitialized(): void {
  try {
    localStorage.setItem(USER_DATA_FLAG_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function isUserDataInitialized(): boolean {
  try {
    return localStorage.getItem(USER_DATA_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

export function collectLocalStorageSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(BACKUP_PREFIX)) {
      const value = localStorage.getItem(key);
      if (value !== null) out[key] = value;
    }
  }
  return out;
}

export async function fetchDatabaseBackup(): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${FINANCE_API_BASE}/api/v1/backup/export`);
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function createBackupBundle(includeDatabase = true): Promise<AppBackupBundle> {
  markUserDataInitialized();
  const database = includeDatabase ? await fetchDatabaseBackup() : null;
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    localStorage: collectLocalStorageSnapshot(),
    database,
  };
}

export function downloadBackupBundle(bundle: AppBackupBundle, filename?: string): void {
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    filename ?? `wealth-symmetry-backup-${bundle.exportedAt.slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function restoreBackupBundle(bundle: AppBackupBundle): void {
  if (bundle.version !== 1 || !bundle.localStorage) {
    throw new Error("Неверный формат файла резервной копии");
  }
  for (const [key, value] of Object.entries(bundle.localStorage)) {
    if (!key.startsWith(BACKUP_PREFIX)) continue;
    localStorage.setItem(key, value);
  }
  markUserDataInitialized();
}

export function loadBackupHistory(): AppBackupBundle[] {
  try {
    const raw = localStorage.getItem(AUTO_BACKUP_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AppBackupBundle[];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_AUTO_SNAPSHOTS) : [];
  } catch {
    return [];
  }
}

export function pushBackupToHistory(bundle: AppBackupBundle): void {
  const history = loadBackupHistory();
  history.unshift(bundle);
  localStorage.setItem(
    AUTO_BACKUP_HISTORY_KEY,
    JSON.stringify(history.slice(0, MAX_AUTO_SNAPSHOTS)),
  );
}

export function formatBackupTimestamp(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function getBackupFromHistory(index: number): AppBackupBundle {
  const history = loadBackupHistory();
  const bundle = history[index];
  if (!bundle) throw new Error("Резервная копия не найдена");
  return bundle;
}

export function restoreBackupFromHistory(index: number): AppBackupBundle {
  const bundle = getBackupFromHistory(index);
  restoreBackupBundle(bundle);
  return bundle;
}

export function loadAutoBackupInterval(): AutoBackupInterval {
  try {
    const v = localStorage.getItem(AUTO_BACKUP_INTERVAL_KEY);
    if (v === "daily" || v === "weekly" || v === "off") return v;
  } catch {
    /* ignore */
  }
  return "off";
}

export function saveAutoBackupInterval(interval: AutoBackupInterval): void {
  localStorage.setItem(AUTO_BACKUP_INTERVAL_KEY, interval);
}

function intervalMs(interval: AutoBackupInterval): number {
  if (interval === "daily") return 24 * 60 * 60 * 1000;
  if (interval === "weekly") return 7 * 24 * 60 * 60 * 1000;
  return Infinity;
}

export async function runAutoBackupIfDue(interval: AutoBackupInterval): Promise<boolean> {
  if (interval === "off") return false;
  const last = localStorage.getItem(AUTO_BACKUP_LAST_KEY);
  const lastMs = last ? Date.parse(last) : 0;
  if (Date.now() - lastMs < intervalMs(interval)) return false;

  const bundle = await createBackupBundle(true);
  pushBackupToHistory(bundle);
  localStorage.setItem(AUTO_BACKUP_LAST_KEY, bundle.exportedAt);
  return true;
}

export async function parseBackupFile(file: File): Promise<AppBackupBundle> {
  const text = await file.text();
  const parsed = JSON.parse(text) as AppBackupBundle;
  if (parsed.version !== 1) throw new Error("Неподдерживаемая версия бэкапа");
  return parsed;
}
