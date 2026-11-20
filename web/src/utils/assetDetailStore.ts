import type { GoalHistoryRow, GoalPeriodGranularity } from "../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../types/assetPortfolio";

const STORAGE_KEY = "finance-asset-details";

export interface AssetDetailData {
  /** Канон — только месячные периоды; legacy: могли сохраниться строки Q/H/год */
  valueRows: PortfolioValueRow[];
  profitRows: GoalHistoryRow[];
  /** Шаг таблицы «Стоимость в портфеле» при последнем сохранении */
  valueDisplayGranularity?: GoalPeriodGranularity;
}

type Store = Record<string, AssetDetailData>;

function loadStore(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch {
    /* ignore */
  }
  return {};
}

function saveStore(store: Store): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

export function loadAssetDetail(assetId: string): AssetDetailData | null {
  const data = loadStore()[assetId];
  if (!data?.valueRows?.length) return null;
  return {
    valueRows: data.valueRows.map((r) => ({ ...r })),
    profitRows: (data.profitRows ?? []).map((r) => ({ ...r })),
  };
}

export function saveAssetDetail(assetId: string, data: AssetDetailData): void {
  const store = loadStore();
  store[assetId] = {
    valueRows: data.valueRows.map((r) => ({ ...r })),
    profitRows: data.profitRows.map((r) => ({ ...r })),
  };
  saveStore(store);
}

export function deleteAssetDetail(assetId: string): void {
  const store = loadStore();
  delete store[assetId];
  saveStore(store);
}

export function loadAllAssetDetails(): Store {
  return loadStore();
}

export function restoreAllAssetDetails(store: Store): void {
  saveStore(store);
}
