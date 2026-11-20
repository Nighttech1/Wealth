import type { GoalHistoryRow, GoalPeriodGranularity } from "../data/mockFinancialGoals";
import { defaultPeriodLabel } from "../data/mockFinancialGoals";

/** Строка таблицы «Стоимость в портфеле» с приростом и пополнениями */
export interface PortfolioValueRow extends GoalHistoryRow {
  growthPlan: number;
  growthFact: number;
  contributionPlan: number;
  contributionFact: number;
}

export function emptyPortfolioRow(
  granularity: GoalPeriodGranularity,
  index: number,
): PortfolioValueRow {
  return {
    period: defaultPeriodLabel(granularity, index),
    granularity,
    plan: 0,
    fact: 0,
    growthPlan: 0,
    growthFact: 0,
    contributionPlan: 0,
    contributionFact: 0,
  };
}

/** База для показателей: стоимость минус органический прирост и пополнения */
export function adjustedPortfolioValue(
  row: PortfolioValueRow,
  mode: "plan" | "fact",
): number {
  const value = mode === "plan" ? row.plan : row.fact;
  const growth = mode === "plan" ? row.growthPlan : row.growthFact;
  const contribution = mode === "plan" ? row.contributionPlan : row.contributionFact;
  return Math.max(0, value - growth - contribution);
}
