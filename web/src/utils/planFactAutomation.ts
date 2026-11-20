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
  const withClosedFields = rows.map((row) => {
    const closed = isPeriodClosedForFact(row.period, row.granularity, now);
    if (!closed) {
      return {
        ...row,
        fact: 0,
        contributionFact: 0,
        growthFact: 0,
      };
    }
    return {
      ...row,
      fact: row.plan,
      contributionFact: row.contributionPlan,
    };
  });

  let cumulativeContributionPlan = 0;
  let cumulativeContributionFact = 0;

  return withClosedFields.map((row) => {
    cumulativeContributionPlan = roundMoney(
      cumulativeContributionPlan + row.contributionPlan,
    );
    cumulativeContributionFact = roundMoney(
      cumulativeContributionFact + row.contributionFact,
    );

    const growthPlan = roundMoney(row.plan - cumulativeContributionPlan);
    const growthFact = isPeriodClosedForFact(row.period, row.granularity, now)
      ? roundMoney(Math.max(0, row.fact - cumulativeContributionFact))
      : 0;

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
