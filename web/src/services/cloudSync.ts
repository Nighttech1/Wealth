/**
 * Синхронизация ключей finance-* между localStorage и PostgreSQL.
 * Модель как в Sputnik: pull при старте, anti-zero guards, push только вручную.
 */

import {
  collectLocalStorageSnapshot,
  markUserDataInitialized,
} from "./appBackup";
import { syncStateUrlCandidates } from "./syncPaths";
import {
  findDestructiveKeyClears,
  hasMeaningfulSyncData,
} from "./syncGuards";

export const CLOUD_SYNC_AT_KEY = "finance-cloud-sync-at";
export const PENDING_CLOUD_RESET_KEY = "finance-pending-cloud-reset";
export const SYNC_HAS_PULLED_ONCE_KEY = "finance-sync-has-pulled-once";
export const SYNC_LAST_PUSH_AT_KEY = "finance-sync-last-push-at";

/** Не отправляем на сервер — только локальные метки */
const LOCAL_ONLY_KEYS = new Set([
  CLOUD_SYNC_AT_KEY,
  SYNC_HAS_PULLED_ONCE_KEY,
  SYNC_LAST_PUSH_AT_KEY,
]);

export type CloudSyncResult = "pulled" | "pushed" | "unchanged" | "offline";

export interface CloudSyncStartupOutcome {
  result: CloudSyncResult;
  dataApplied: boolean;
}

export type CloudSyncStatus = "idle" | "syncing" | "synced" | "error" | "offline";

export interface RemoteSyncState {
  keys: Record<string, string>;
  updated_at: string | null;
}

export interface CloudSyncStatusMeta {
  lastSyncAt?: string | null;
  message?: string;
}

let suppressCloudPush = false;
let hooksInstalled = false;
let activeSyncUrl: string | null = null;
let statusCallback: ((status: CloudSyncStatus, meta?: CloudSyncStatusMeta) => void) | null =
  null;

export function setCloudSyncStatusCallback(
  cb: ((status: CloudSyncStatus, meta?: CloudSyncStatusMeta) => void) | null,
): void {
  statusCallback = cb;
}

function reportStatus(status: CloudSyncStatus, meta?: CloudSyncStatusMeta): void {
  statusCallback?.(status, meta);
}

const OFFLINE_HINT =
  "Нет связи с сервером. Локальные данные сохранены. Нажмите облако для повтора или загрузите бэкап в Настройках.";

const EMPTY_SERVER_HINT =
  "Резервная копия на сервере пока пуста. Локальные данные сохранены.";

const PUSH_WITHOUT_PULL_HINT =
  "Сначала загрузите данные с сервера (иконка облака), затем отправляйте на сервер.";

async function requestSyncState(
  method: "GET" | "PUT",
  body?: { keys: Record<string, string>; updated_at: string; forceEmptySync?: boolean; expected_revision?: string },
  headers?: Record<string, string>,
): Promise<Response | null> {
  const urls = activeSyncUrl
    ? [activeSyncUrl, ...syncStateUrlCandidates().filter((u) => u !== activeSyncUrl)]
    : syncStateUrlCandidates();

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method,
        headers: {
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok || res.status === 409) {
        activeSyncUrl = url;
        return res;
      }
    } catch {
      /* пробуем следующий URL */
    }
  }
  return null;
}

export function collectSyncKeys(): Record<string, string> {
  const snap = collectLocalStorageSnapshot();
  for (const key of LOCAL_ONLY_KEYS) {
    delete snap[key];
  }
  return snap;
}

export function getLocalSyncAtMs(): number {
  try {
    const raw = localStorage.getItem(CLOUD_SYNC_AT_KEY);
    if (!raw) return 0;
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : 0;
  } catch {
    return 0;
  }
}

export function setLocalSyncAt(iso: string): void {
  try {
    localStorage.setItem(CLOUD_SYNC_AT_KEY, iso);
  } catch {
    /* ignore */
  }
}

export function hasPulledOnce(): boolean {
  try {
    return localStorage.getItem(SYNC_HAS_PULLED_ONCE_KEY) === "1";
  } catch {
    return false;
  }
}

function markPulledOnce(): void {
  try {
    localStorage.setItem(SYNC_HAS_PULLED_ONCE_KEY, "1");
  } catch {
    /* ignore */
  }
}

function markLastPushAt(): void {
  try {
    localStorage.setItem(SYNC_LAST_PUSH_AT_KEY, new Date().toISOString());
  } catch {
    /* ignore */
  }
}

/** @deprecated Используется только в тестах legacy-логики */
export function shouldPullRemote(
  localAtMs: number,
  remote: RemoteSyncState | null,
  localKeys?: Record<string, string>,
): boolean {
  if (!remote?.updated_at) return false;
  const remoteMs = Date.parse(remote.updated_at);
  if (!Number.isFinite(remoteMs)) return false;
  const keyCount = Object.keys(remote.keys ?? {}).length;
  if (keyCount === 0) return false;
  const localKeyCount = localKeys ? Object.keys(localKeys).length : 0;
  if (localKeyCount === 0) return true;
  return remoteMs > localAtMs;
}

/** @deprecated Используется только в тестах legacy-логики */
export function shouldPushLocal(
  localAtMs: number,
  remote: RemoteSyncState | null,
  localKeys: Record<string, string>,
): boolean {
  const localKeyCount = Object.keys(localKeys).length;
  if (localKeyCount === 0) return false;
  if (!remote?.updated_at) return true;
  const remoteMs = Date.parse(remote.updated_at);
  if (!Number.isFinite(remoteMs)) return true;
  return localAtMs > remoteMs;
}

export function applySyncKeys(keys: Record<string, string>): void {
  suppressCloudPush = true;
  try {
    for (const [key, value] of Object.entries(keys)) {
      if (!key.startsWith("finance-") || LOCAL_ONLY_KEYS.has(key)) continue;
      localStorage.setItem(key, value);
    }
    markUserDataInitialized();
  } finally {
    suppressCloudPush = false;
  }
}

export async function fetchRemoteSyncState(): Promise<RemoteSyncState | null> {
  try {
    const res = await requestSyncState("GET");
    if (!res?.ok) return null;
    return (await res.json()) as RemoteSyncState;
  } catch {
    return null;
  }
}

// Device credentials, backup archives and browser-only preferences stay out of scheduled transfers.
const financialKeys = new Set([
  "finance-portfolio", "finance-asset-details", "finance-asset-monthly-snapshots",
  "finance-budget-plan-snapshots", "finance-budget-store", "finance-budget-upcoming",
  "finance-comparison-sessions", "finance-goals", "finance-market-asset-monthly-snapshots",
  "finance-market-portfolio", "finance-market-purchase-plan", "finance-year-financial-params",
]);
let knownRemote: Record<string, string> | null = null;

export async function synchronizeFinancialRecords(): Promise<{ applied: boolean; message: string }> {
  const remote = await fetchRemoteSyncState();
  if (!remote) return {applied:false, message:"Не удалось сверить данные этого браузера."};
  const before = collectSyncKeys();
  const uploads: Record<string, string> = {};
  const downloads: Record<string, string> = {};
  let conflicts = false;
  for (const key of financialKeys) {
    const local = before[key], server = remote.keys[key], previous = knownRemote?.[key];
    if (local === server) continue;
    if (local === previous && server !== undefined) downloads[key] = server;
    else if (server === previous && local !== undefined) uploads[key] = local;
    else conflicts = true;
  }
  let saved = remote.keys;
  if (Object.keys(uploads).length) {
    const res = await requestSyncState("PUT", {
      keys: {...Object.fromEntries(Object.entries(remote.keys).filter(([k]) => financialKeys.has(k))), ...uploads},
      updated_at: new Date().toISOString(), expected_revision: remote.updated_at ?? "",
    });
    if (!res?.ok) return {applied:false, message:"Локальные изменения сохранены. Сверка с сервером будет повторена."};
    saved = (await res.json() as RemoteSyncState).keys;
  }
  // Only apply a remote value if the user has not edited that field during the request.
  for (const key of Object.keys(downloads)) {
    if (localStorage.getItem(key) !== (before[key] ?? null)) delete downloads[key];
  }
  const applied = Object.keys(downloads).length > 0;
  if (applied) applySyncKeys(downloads);
  const next = {...knownRemote};
  for (const key of financialKeys) {
    if (before[key] === remote.keys[key] || key in uploads || key in downloads) next[key] = saved[key]!;
  }
  knownRemote = next;
  return {applied, message: conflicts ? "Есть изменения одного раздела на двух устройствах. Проверь облачную копию." : ""};
}

function validatePull(remote: RemoteSyncState, localKeys: Record<string, string>): string | null {
  const remoteKeys = remote.keys ?? {};
  const remoteMeaningful = hasMeaningfulSyncData(remoteKeys);
  const localMeaningful = hasMeaningfulSyncData(localKeys);

  if (!remoteMeaningful && localMeaningful) {
    return EMPTY_SERVER_HINT;
  }
  return null;
}

export async function pushCloudState(): Promise<{ ok: boolean; remoteApplied: boolean }> {
  if (suppressCloudPush) {
    return { ok: false, remoteApplied: false };
  }
  if (!hasPulledOnce()) {
    reportStatus("error", { message: PUSH_WITHOUT_PULL_HINT });
    return { ok: false, remoteApplied: false };
  }

  const keys = collectSyncKeys();
  if (!hasMeaningfulSyncData(keys)) {
    reportStatus("idle", { message: "Нет данных для отправки" });
    return { ok: true, remoteApplied: false };
  }

  const updatedAt = new Date().toISOString();
  reportStatus("syncing");
  try {
    const res = await requestSyncState("PUT", { keys, updated_at: updatedAt });
    if (!res) {
      reportStatus("offline", { message: OFFLINE_HINT });
      return { ok: false, remoteApplied: false };
    }
    if (res.status === 409) {
      const body = (await res.json()) as {
        detail?: RemoteSyncState & { message?: string; reason?: string };
      };
      const detail = body.detail;
      if (detail?.reason === "newer_on_server" && detail.keys && detail.updated_at) {
        applySyncKeys(detail.keys);
        knownRemote = detail.keys;
        setLocalSyncAt(detail.updated_at);
        reportStatus("synced", {
          lastSyncAt: detail.updated_at,
          message: detail.message ?? "На сервере была новее версия — подтянули",
        });
        return { ok: false, remoteApplied: true };
      }
      reportStatus("error", {
        message: detail?.message ?? "Сервер отклонил отправку (защита от обнуления)",
      });
      return { ok: false, remoteApplied: false };
    }
    if (!res.ok) {
      reportStatus("error", { message: `Ошибка сервера (${res.status})` });
      return { ok: false, remoteApplied: false };
    }
    const saved = (await res.json()) as { updated_at?: string; keys?: Record<string,string> };
    knownRemote = saved.keys ?? keys;
    const at = saved.updated_at ?? updatedAt;
    setLocalSyncAt(at);
    markLastPushAt();
    reportStatus("synced", { lastSyncAt: at, message: "Данные отправлены на сервер" });
    return { ok: true, remoteApplied: false };
  } catch {
    reportStatus("offline", { message: OFFLINE_HINT });
    return { ok: false, remoteApplied: false };
  }
}

export async function pullCloudState(): Promise<boolean> {
  reportStatus("syncing");
  const localKeys = collectSyncKeys();
  const remote = await fetchRemoteSyncState();
  if (!remote) {
    reportStatus("offline", { message: OFFLINE_HINT });
    return false;
  }

  markPulledOnce();

  const pullError = validatePull(remote, localKeys);
  if (pullError) {
    reportStatus(pullError === EMPTY_SERVER_HINT ? "idle" : "error", { message: pullError });
    return false;
  }

  const remoteKeys = remote.keys ?? {};
  if (!hasMeaningfulSyncData(remoteKeys)) {
    reportStatus("idle", { message: "На сервере пока нет данных" });
    return false;
  }

  knownRemote = remoteKeys;
  applySyncKeys(remoteKeys);
  if (remote.updated_at) setLocalSyncAt(remote.updated_at);
  reportStatus("synced", { lastSyncAt: remote.updated_at, message: "Данные загружены с сервера" });
  return true;
}

/** Хуки отключены — push только вручную (как в Sputnik). */
export function installCloudSyncHooks(): void {
  if (hooksInstalled || typeof window === "undefined") return;
  hooksInstalled = true;
}

/** Pull при старте: сервер — источник правды, anti-zero guard. */
export async function syncOnStartup(): Promise<CloudSyncStartupOutcome> {
  reportStatus("syncing");
  const localKeys = collectSyncKeys();

  const remote = await fetchRemoteSyncState();
  if (!remote) {
    reportStatus("offline", { message: OFFLINE_HINT });
    return { result: "offline", dataApplied: false };
  }

  knownRemote = remote.keys ?? {};
  markPulledOnce();

  const pullError = validatePull(remote, localKeys);
  if (pullError) {
    reportStatus(pullError === EMPTY_SERVER_HINT ? "idle" : "error", { message: pullError });
    return { result: "unchanged", dataApplied: false };
  }

  const remoteKeys = remote.keys ?? {};
  if (hasMeaningfulSyncData(remoteKeys)) {
    applySyncKeys(remoteKeys);
    if (remote.updated_at) setLocalSyncAt(remote.updated_at);
    reportStatus("synced", {
      lastSyncAt: remote.updated_at,
      message: "Данные загружены с сервера",
    });
    return { result: "pulled", dataApplied: true };
  }

  if (hasMeaningfulSyncData(localKeys)) {
    reportStatus("synced", { lastSyncAt: remote.updated_at ?? null });
    return { result: "unchanged", dataApplied: false };
  }

  reportStatus("idle", { message: "На сервере пока нет данных" });
  return { result: "unchanged", dataApplied: false };
}

/** После восстановления бэкапа — явная отправка на сервер */
export async function pushCloudStateAfterRestore(): Promise<void> {
  markPulledOnce();
  suppressCloudPush = true;
  try {
    await pushCloudState();
  } finally {
    suppressCloudPush = false;
  }
}

/** Для тестов и диагностики */
export { findDestructiveKeyClears, hasMeaningfulSyncData };
