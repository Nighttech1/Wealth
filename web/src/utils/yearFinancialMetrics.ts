import type { GoalHistoryRow } from "../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import { adjustedPortfolioValue } from "../types/assetPortfolio";
import { parseYearFromPeriod } from "./periodYear";

function alignProfitRow(
  valueRow: PortfolioValueRow,
  profitRows: GoalHistoryRow[],
  index: number,
): GoalHistoryRow {
  const byPeriod = profitRows.find((p) => p.period === valueRow.period);
  return (
    byPeriod ??
    profitRows[index] ?? {
      period: valueRow.period,
      granularity: valueRow.granularity,
      plan: 0,
      fact: 0,
    }
  );
}

function cashFlow(row: PortfolioValueRow, profit: GoalHistoryRow, mode: "plan" | "fact"): number {
  return mode === "plan" ? profit.plan + row.growthPlan : profit.fact + row.growthFact;
}

/** NPV за периоды года: Σ CF / (1 + инфляция)^(t/12) */
export function computeNpv(
  valueRows: PortfolioValueRow[],
  profitRows: GoalHistoryRow[],
  inflationPercent: number,
  mode: "plan" | "fact",
): number {
  const rate = inflationPercent / 100;
  let npv = 0;
  valueRows.forEach((row, index) => {
    const profit = alignProfitRow(row, profitRows, index);
    const cf = cashFlow(row, profit, mode);
    npv += cf / Math.pow(1 + rate, (index + 1) / 12);
  });
  return Math.round(npv * 100) / 100;
}

/** Накопленный NPV до месяца index (включительно) */
export function computeCumulativeNpvToIndex(
  valueRows: PortfolioValueRow[],
  profitRows: GoalHistoryRow[],
  inflationPercent: number,
  mode: "plan" | "fact",
  index: number,
): number {
  const rate = inflationPercent / 100;
  let npv = 0;
  for (let i = 0; i <= index && i < valueRows.length; i++) {
    const row = valueRows[i]!;
    const profit = alignProfitRow(row, profitRows, i);
    const cf = cashFlow(row, profit, mode);
    npv += cf / Math.pow(1 + rate, (i + 1) / 12);
  }
  return Math.round(npv * 100) / 100;
}

/** Дисконтированный срок окупаемости, лет */
export function computeDiscountedPaybackYears(
  valueRows: PortfolioValueRow[],
  profitRows: GoalHistoryRow[],
  inflationPercent: number,
  mode: "plan" | "fact",
): number | null {
  if (valueRows.length === 0) return null;

  const first = valueRows[0]!;
  const initialOutlay =
    adjustedPortfolioValue(first, mode) +
    (mode === "plan" ? first.contributionPlan : first.contributionFact);
  if (initialOutlay <= 0) return null;

  const rate = inflationPercent / 100;
  let cumulative = 0;

  for (let i = 0; i < valueRows.length; i++) {
    const row = valueRows[i]!;
    const profit = alignProfitRow(row, profitRows, i);
    const cf = cashFlow(row, profit, mode);
    const discounted = cf / Math.pow(1 + rate, (i + 1) / 12);
    const prev = cumulative;
    cumulative += discounted;

    if (cumulative >= initialOutlay) {
      if (discounted <= 0) return (i + 1) / 12;
      const fraction = (initialOutlay - prev) / discounted;
      return Math.round(((i + fraction) / 12) * 100) / 100;
    }
  }

  return null;
}

/** MOIC = (стоимость на конец + сумма прибыли) / вложенный капитал */
export function computeMoic(
  valueRows: PortfolioValueRow[],
  profitRows: GoalHistoryRow[],
  mode: "plan" | "fact",
): number {
  if (valueRows.length === 0) return 0;

  const first = valueRows[0]!;
  const last = valueRows[valueRows.length - 1]!;
  const startInv = adjustedPortfolioValue(first, mode);
  const totalContributions = valueRows.reduce(
    (sum, row) => sum + (mode === "plan" ? row.contributionPlan : row.contributionFact),
    0,
  );
  const invested = startInv + totalContributions;
  if (invested <= 0) return 0;

  let totalProfit = 0;
  valueRows.forEach((row, index) => {
    const profit = alignProfitRow(row, profitRows, index);
    totalProfit += mode === "plan" ? profit.plan : profit.fact;
  });

  const endValue = mode === "plan" ? last.plan : last.fact;
  return Math.round(((endValue + totalProfit) / invested) * 100) / 100;
}

/** CAGR (% годовых) по первому и последнему периоду года */
export function computeCagr(valueRows: PortfolioValueRow[], mode: "plan" | "fact"): number {
  if (valueRows.length < 2) return 0;

  const first = valueRows[0]!;
  const last = valueRows[valueRows.length - 1]!;
  const start = adjustedPortfolioValue(first, mode);
  const end = mode === "plan" ? last.plan : last.fact;
  if (start <= 0 || end <= 0) return 0;

  const nMonths = valueRows.length;
  const cagr = (Math.pow(end / start, 12 / nMonths) - 1) * 100;
  return Math.round(cagr * 100) / 100;
}

/** Годы, по которым есть хоть какие-то данные в таблицах актива */
export function getYearsWithAssetData(
  valueRows: PortfolioValueRow[],
  profitRows: GoalHistoryRow[],
): number[] {
  const years = new Set<number>();

  for (const row of valueRows) {
    const year = parseYearFromPeriod(row.period);
    if (year === null) continue;
    const hasData =
      row.plan !== 0 ||
      row.fact !== 0 ||
      row.growthPlan !== 0 ||
      row.growthFact !== 0 ||
      row.contributionPlan !== 0 ||
      row.contributionFact !== 0;
    if (hasData) years.add(year);
  }

  for (const row of profitRows) {
    const year = parseYearFromPeriod(row.period);
    if (year === null) continue;
    if (row.plan !== 0 || row.fact !== 0) years.add(year);
  }

  return [...years].sort((a, b) => a - b);
}
