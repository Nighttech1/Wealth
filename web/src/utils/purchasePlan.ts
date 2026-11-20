import { calendarMonthId } from "./calendarMonths";

const STORAGE_KEY = "finance-market-purchase-plan";

const MONTH_NAMES_GENITIVE = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
] as const;

const MONTH_NAMES_NOMINATIVE = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
] as const;

export interface PlannedPurchaseAsset {
  id: string;
  name: string;
  /** Стоимость закупки, ₽ */
  costRub: number;
  /** Ожидаемая стоимость через год, ₽ */
  expectedValueRub: number;
}

export interface PurchasePlanStore {
  /** YYYY-MM */
  monthKey: string;
  /** portfolioId (category id) → planned assets */
  portfolios: Record<string, PlannedPurchaseAsset[]>;
}

export interface PlannedAssetMetrics {
  profitRub: number;
  returnPercent: number | null;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function currentPlanMonthKey(now = new Date()): string {
  return calendarMonthId(now.getFullYear(), now.getMonth());
}

export function purchasePlanMonthLabel(now = new Date()): string {
  return MONTH_NAMES_NOMINATIVE[now.getMonth()] ?? "Месяц";
}

export function purchasePlanMonthLabelGenitive(now = new Date()): string {
  return MONTH_NAMES_GENITIVE[now.getMonth()] ?? "месяца";
}

export function computePlannedAssetMetrics(
  asset: Pick<PlannedPurchaseAsset, "costRub" | "expectedValueRub">,
): PlannedAssetMetrics {
  const profitRub = roundMoney(asset.expectedValueRub - asset.costRub);
  const returnPercent =
    asset.costRub > 0 ? roundMoney((profitRub / asset.costRub) * 1000) / 10 : null;
  return { profitRub, returnPercent };
}

export function expectedValueFromGrowth(costRub: number, growthPercent: number): number {
  return roundMoney(costRub * (1 + growthPercent / 100));
}

export function growthPercentFromExpectedValue(costRub: number, expectedValueRub: number): number | null {
  if (costRub <= 0) return null;
  return roundMoney(((expectedValueRub - costRub) / costRub) * 1000) / 10;
}

export function emptyPurchasePlan(now = new Date()): PurchasePlanStore {
  return { monthKey: currentPlanMonthKey(now), portfolios: {} };
}

export function loadPurchasePlan(now = new Date()): PurchasePlanStore {
  const monthKey = currentPlanMonthKey(now);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PurchasePlanStore;
      if (parsed && typeof parsed === "object" && parsed.monthKey === monthKey) {
        return {
          monthKey,
          portfolios: parsed.portfolios ?? {},
        };
      }
    }
  } catch {
    /* ignore */
  }
  return emptyPurchasePlan(now);
}

export function savePurchasePlan(plan: PurchasePlanStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plan));
  } catch {
    /* ignore */
  }
}

export function portfolioPlanTotalMetrics(assets: PlannedPurchaseAsset[]): {
  totalCost: number;
  totalExpected: number;
  totalProfit: number;
  totalReturnPercent: number | null;
} {
  let totalCost = 0;
  let totalExpected = 0;
  for (const a of assets) {
    totalCost += a.costRub;
    totalExpected += a.expectedValueRub;
  }
  totalCost = roundMoney(totalCost);
  totalExpected = roundMoney(totalExpected);
  const totalProfit = roundMoney(totalExpected - totalCost);
  const totalReturnPercent =
    totalCost > 0 ? roundMoney((totalProfit / totalCost) * 1000) / 10 : null;
  return { totalCost, totalExpected, totalProfit, totalReturnPercent };
}
