import type { GoalHistoryRow } from "../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import type { GoalTimeRange } from "./goalChart";

export interface PortfolioChartPoint {
  month: string;
  value: number | null;
  contributions: number | null;
}

function sliceRows<T>(rows: T[], range: GoalTimeRange): T[] {
  if (range === "all") return rows;
  const n = range === "3m" ? 3 : range === "6m" ? 6 : 12;
  return rows.slice(-n);
}

export function buildPortfolioValueChartData(
  rows: PortfolioValueRow[],
  range: GoalTimeRange,
): PortfolioChartPoint[] {
  const sliced = sliceRows(rows, range);
  let cumContribPlan = 0;
  let cumContribFact = 0;
  return sliced.map((r) => {
    cumContribPlan += r.contributionPlan > 0 ? r.contributionPlan : 0;
    cumContribFact += r.contributionFact > 0 ? r.contributionFact : 0;
    return {
      month: r.period,
      value: r.fact > 0 ? r.fact : r.plan > 0 ? r.plan : null,
      contributions:
        cumContribFact > 0
          ? cumContribFact
          : cumContribPlan > 0
            ? cumContribPlan
            : null,
    };
  });
}

export type { GoalTimeRange };

export type AssetSeriesMode = "cumulative" | "period";

export function buildAssetSeriesChartData(
  rows: GoalHistoryRow[],
  range: GoalTimeRange,
  mode: AssetSeriesMode = "cumulative",
) {
  const hist = sliceRows(rows, range);
  if (mode === "period") {
    return hist.map((p) => ({
      month: p.period,
      periodActual: p.fact,
      periodPlanned: p.plan,
      cumulativeActual: p.fact,
      cumulativePlanned: p.plan,
      plannedMonthly: null,
      isFuture: false,
    }));
  }
  let cumFact = 0;
  let cumPlan = 0;
  return hist.map((p) => {
    cumFact += p.fact;
    cumPlan += p.plan;
    return {
      month: p.period,
      periodActual: p.fact,
      periodPlanned: p.plan,
      cumulativeActual: cumFact,
      cumulativePlanned: cumPlan,
      plannedMonthly: null,
      isFuture: false,
    };
  });
}
