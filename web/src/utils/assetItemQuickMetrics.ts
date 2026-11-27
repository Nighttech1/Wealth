import type { GoalHistoryRow, GoalPeriodGranularity } from "../data/mockFinancialGoals";
import type { AssetItem } from "../types/asset";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import type { YearFinancialParams } from "../types/yearFinancialParams";
import { DEFAULT_YEAR_FINANCIAL_PARAMS } from "../types/yearFinancialParams";
import {
  computeAssetMetricRows,
  metricDisplayValue,
} from "./assetMetrics";
import { loadAssetDetail } from "./assetDetailStore";
import { enrichPortfolioValueRows } from "./planFactAutomation";
import { filterRowsByYear } from "./periodYear";

export function seedValueRowsForItem(item: AssetItem): PortfolioValueRow[] {
  const y = new Date().getFullYear();
  return Array.from({ length: 6 }, (_, i) => {
    const plan = Math.round(item.valueRub * (0.9 + i * 0.02));
    const fact = Math.round(item.valueRub * (0.88 + i * 0.025));
    const contribution = Math.round(fact * 0.05);
    return {
      period: `${["Янв", "Фев", "Мар", "Апр", "Май", "Июн"][i]} ${y}`,
      granularity: "month" as GoalPeriodGranularity,
      plan,
      fact,
      growthPlan: Math.round(plan * 0.03),
      growthFact: Math.round(fact * 0.025),
      contributionPlan: contribution,
      contributionFact: contribution,
    };
  });
}

export function seedProfitRowsForItem(item: AssetItem): GoalHistoryRow[] {
  const base = item.valueRub * 0.05;
  const y = new Date().getFullYear();
  return Array.from({ length: 6 }, (_, i) => ({
    period: `${["Янв", "Фев", "Мар", "Апр", "Май", "Июн"][i]} ${y}`,
    granularity: "month" as GoalPeriodGranularity,
    plan: Math.round(base * 1.1),
    fact: Math.round(base * (0.9 + i * 0.05)),
  }));
}

export interface AssetQuickMetrics {
  npvLabel: string;
  irrLabel: string;
  hasRealData: boolean;
}

/** NPV и IRR для карточки актива — текущий календарный год, сохранённые таблицы */
export function getAssetQuickMetrics(
  item: AssetItem,
  yearParams: YearFinancialParams = DEFAULT_YEAR_FINANCIAL_PARAMS,
  year: number = new Date().getFullYear(),
  money?: (value: number) => string,
): AssetQuickMetrics {
  const stored = loadAssetDetail(item.id);
  if (!stored?.valueRows?.length) {
    return { npvLabel: "—", irrLabel: "—", hasRealData: false };
  }

  const valueRows = enrichPortfolioValueRows(stored.valueRows);
  const profitRows = stored.profitRows ?? [];
  const yearValues = filterRowsByYear(valueRows, year);
  const yearProfit = filterRowsByYear(profitRows, year);

  if (yearValues.length === 0) {
    return { npvLabel: "—", irrLabel: "—", hasRealData: false };
  }

  const npvRows = computeAssetMetricRows("npv", yearValues, yearProfit, yearParams);
  const irrRows = computeAssetMetricRows("irr", yearValues, yearProfit, yearParams);
  const npvFact = npvRows.at(-1)?.fact ?? 0;
  const irrFact = irrRows.at(-1)?.fact ?? 0;

  return {
    npvLabel: metricDisplayValue("npv", npvFact, money),
    irrLabel: metricDisplayValue("irr", irrFact),
    hasRealData: true,
  };
}
