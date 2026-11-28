import { directorValues, mergePeriods } from "../services/directorValues";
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

export function loadAssetDetail(assetId: string, profitMetric?: "plan" | "fact"): AssetDetailData | null {
  const data = loadStore()[assetId];
  const entries = directorValues().filter(v=>v.target===assetId);
  if (!data && !entries.length) return null;
  const blank = {period:"",granularity:"month" as const,plan:0,fact:0};
  return {
    valueRows: mergePeriods(data?.valueRows ?? [],entries.filter(v=>v.scope==="value"),
      {...blank,contributionPlan:0,contributionFact:0,growthPlan:0,growthFact:0}),
    profitRows: mergePeriods(data?.profitRows ?? [],entries.filter(v=>v.scope==="profit" && (!profitMetric || v.metric===profitMetric)),blank),
    valueDisplayGranularity: data?.valueDisplayGranularity,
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
