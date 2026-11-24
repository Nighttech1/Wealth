import type { GoalHistoryRow, GoalPeriodGranularity } from "../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import { MONTHS_PER } from "./goalGranularity";
import { monthPeriodsForGranularityPeriod } from "./periodSequence";

const MONTH_KEYS: [string, number][] = [
  ["янв", 0],
  ["фев", 1],
  ["мар", 2],
  ["апр", 3],
  ["ма", 4],
  ["июн", 5],
  ["июл", 6],
  ["авг", 7],
  ["сен", 8],
  ["окт", 9],
  ["ноя", 10],
  ["дек", 11],
];

export function parseMonthPeriod(period: string): { year: number; month: number } | null {
  const yearMatch = period.match(/(20\d{2})/);
  const year = yearMatch ? parseInt(yearMatch[1]!, 10) : new Date().getFullYear();
  const lower = period.toLowerCase();
  for (const [key, month] of MONTH_KEYS) {
    if (lower.includes(key)) return { year, month };
  }
  return null;
}

/** Период завершён: факт подставляется с 1-го числа следующего месяца */
export function isPeriodClosedForFact(
  period: string,
  granularity: GoalPeriodGranularity,
  now = new Date(),
): boolean {
  if (granularity !== "month") return false;
  const parsed = parseMonthPeriod(period);
  if (!parsed) return false;
  const closeAt = new Date(parsed.year, parsed.month + 1, 1);
  return now >= closeAt;
}

export function applyAutomaticFacts<T extends GoalHistoryRow>(
  rows: T[],
  now = new Date(),
): T[] {
  return rows.map((row) => {
    if (!isPeriodClosedForFact(row.period, row.granularity, now)) {
      return { ...row, fact: 0 };
    }
    return { ...row, fact: row.plan };
  });
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

/** План/факт стоимости + пополнения → прирост; факт и пополн.·факт — автоматически */
export function enrichPortfolioValueRows(
  rows: PortfolioValueRow[],
  now = new Date(),
): PortfolioValueRow[] {
  void now;
  let previousFact:number|undefined;
  return rows.map((row,index) => {
    const previous=rows[index-1];
    const growthPlan=previous ? roundMoney(row.plan-previous.plan-row.contributionPlan) : row.growthPlan;
    const observed=Boolean(row.fact || row.contributionFact || row.growthFact);
    const growthFact=observed && previousFact!==undefined
      ? roundMoney(row.fact-previousFact-row.contributionFact) : row.growthFact;
    if(observed) previousFact=row.fact;
    return {
      ...row,
      growthPlan,
      growthFact,
    };
  });
}

export function formatReadOnlyMoney(value: number): string {
  if (!value) return "—";
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(value);
}

/** Блокировка ввода: месяц завершён (факт заполнен) — для любого масштаба. */
export function isPortfolioRowInputLocked(
  displayPeriod: string,
  granularity: GoalPeriodGranularity,
  canonicalMonthlyRows: PortfolioValueRow[],
  now = new Date(),
): boolean {
  if (granularity === "month") {
    return isPeriodClosedForFact(displayPeriod, "month", now);
  }

  const per = MONTHS_PER[granularity] ?? 1;
  const monthPeriods = monthPeriodsForGranularityPeriod(displayPeriod, granularity, per);
  if (monthPeriods.length === 0) return false;

  const canonicalByPeriod = new Map(canonicalMonthlyRows.map((r) => [r.period, r]));
  const monthsInPeriod = monthPeriods
    .map((p) => canonicalByPeriod.get(p))
    .filter((r): r is PortfolioValueRow => r !== undefined);

  if (monthsInPeriod.length === 0) return false;
  return monthsInPeriod.every((m) => isPeriodClosedForFact(m.period, "month", now));
}
