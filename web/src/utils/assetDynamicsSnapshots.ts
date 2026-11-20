import type { AssetCategory } from "../types/asset";
import { calendarMonthId } from "./calendarMonths";

/** Снимки раздела «Активы» */
export const ASSETS_SNAPSHOT_STORAGE_KEY = "finance-asset-monthly-snapshots";
/** Снимки раздела «Финансовый рынок» — отдельно от «Активов» */
export const MARKET_SNAPSHOT_STORAGE_KEY = "finance-market-asset-monthly-snapshots";

/** `YYYY-MM` → assetId → valueRub */
export type SnapshotStore = Record<string, Record<string, number>>;

export function loadSnapshots(storageKey = ASSETS_SNAPSHOT_STORAGE_KEY): SnapshotStore {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) return JSON.parse(raw) as SnapshotStore;
  } catch {
    /* ignore */
  }
  return {};
}

function valuesFromCategories(categories: AssetCategory[]): Record<string, number> {
  const values: Record<string, number> = {};
  for (const cat of categories) {
    for (const item of cat.items) {
      values[item.id] = item.valueRub;
    }
  }
  return values;
}

/** Снимок стоимостей активов на конец текущего календарного месяца */
export function snapshotPortfolioMonth(
  categories: AssetCategory[],
  date = new Date(),
  storageKey = ASSETS_SNAPSHOT_STORAGE_KEY,
): void {
  const key = calendarMonthId(date.getFullYear(), date.getMonth());
  const values = valuesFromCategories(categories);

  const store = loadSnapshots(storageKey);
  store[key] = { ...store[key], ...values };
  saveSnapshotStore(store, storageKey);
}

/** Записывает текущие стоимости активов в снимок месяца (для автозаполнения динамики) */
export function syncSnapshotsFromPortfolio(
  categories: AssetCategory[],
  date = new Date(),
  storageKey = ASSETS_SNAPSHOT_STORAGE_KEY,
): SnapshotStore {
  snapshotPortfolioMonth(categories, date, storageKey);
  return loadSnapshots(storageKey);
}

export function getSnapshotValue(
  store: SnapshotStore,
  calendarMonthIdKey: string,
  assetId: string,
): number | undefined {
  return store[calendarMonthIdKey]?.[assetId];
}

export function allSnapshotCalendarMonths(store: SnapshotStore): string[] {
  return Object.keys(store).filter((k) => /^\d{4}-\d{2}$/.test(k)).sort();
}

export function mergeSnapshotStore(
  base: SnapshotStore,
  patch: SnapshotStore,
): SnapshotStore {
  const next: SnapshotStore = { ...base };
  for (const [monthId, values] of Object.entries(patch)) {
    next[monthId] = { ...next[monthId], ...values };
  }
  return next;
}

export function saveSnapshotStore(
  store: SnapshotStore,
  storageKey = ASSETS_SNAPSHOT_STORAGE_KEY,
): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}
