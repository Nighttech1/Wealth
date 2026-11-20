import type { GoalHistoryRow } from "../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import { periodsMatch } from "./periodMatch";

function findRowIndexByPeriod(rows: { period: string }[], patchPeriod: string): number {
  const exact = rows.findIndex((r) => r.period === patchPeriod);
  if (exact >= 0) return exact;
  return rows.findIndex((r) => periodsMatch(r.period, patchPeriod));
}

function coerceNum(value: unknown, fallback: number): number {
  if (typeof value === "number" && !Number.isNaN(value)) return value;
  if (typeof value === "string") {
    const n = Number(value.replace(/\s/g, "").replace(",", "."));
    if (!Number.isNaN(n)) return n;
  }
  return fallback;
}

export function mergeGoalHistoryRows(
  base: GoalHistoryRow[],
  patch: GoalHistoryRow[],
): GoalHistoryRow[] {
  const next = base.map((r) => ({ ...r }));
  for (const p of patch) {
    const idx = findRowIndexByPeriod(next, p.period);
    const granularity = p.granularity ?? next[0]?.granularity ?? "month";
    if (idx >= 0) {
      const cur = next[idx]!;
      next[idx] = {
        ...cur,
        plan: p.plan !== undefined ? coerceNum(p.plan, cur.plan) : cur.plan,
        fact: p.fact !== undefined ? coerceNum(p.fact, cur.fact) : cur.fact,
        granularity,
      };
    } else {
      next.push({
        period: p.period,
        granularity,
        plan: coerceNum(p.plan, 0),
        fact: coerceNum(p.fact, 0),
      });
    }
  }
  return next;
}

export function mergePortfolioValueRows(
  base: PortfolioValueRow[],
  patch: PortfolioValueRow[],
): PortfolioValueRow[] {
  const next = base.map((r) => ({ ...r }));
  for (const p of patch) {
    const idx = findRowIndexByPeriod(next, p.period);
    const granularity = p.granularity ?? next[0]?.granularity ?? "month";
    if (idx >= 0) {
      const cur = next[idx]!;
      next[idx] = {
        ...cur,
        plan: p.plan !== undefined ? coerceNum(p.plan, cur.plan) : cur.plan,
        fact: p.fact !== undefined ? coerceNum(p.fact, cur.fact) : cur.fact,
        growthPlan:
          p.growthPlan !== undefined ? coerceNum(p.growthPlan, cur.growthPlan) : cur.growthPlan,
        growthFact:
          p.growthFact !== undefined ? coerceNum(p.growthFact, cur.growthFact) : cur.growthFact,
        contributionPlan:
          p.contributionPlan !== undefined
            ? coerceNum(p.contributionPlan, cur.contributionPlan)
            : cur.contributionPlan,
        contributionFact:
          p.contributionFact !== undefined
            ? coerceNum(p.contributionFact, cur.contributionFact)
            : cur.contributionFact,
        granularity,
      };
    } else {
      next.push({
        period: p.period,
        granularity,
        plan: coerceNum(p.plan, 0),
        fact: coerceNum(p.fact, 0),
        growthPlan: coerceNum(p.growthPlan, 0),
        growthFact: coerceNum(p.growthFact, 0),
        contributionPlan: coerceNum(p.contributionPlan, 0),
        contributionFact: coerceNum(p.contributionFact, 0),
      });
    }
  }
  return next;
}
