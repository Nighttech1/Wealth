import { defaultPeriodLabel, type FinancialGoal, type GoalHistoryRow } from "../data/mockFinancialGoals";
import { nextPeriodLabel } from "./periodSequence";
import { rowsToMonthlySlots } from "./goalGranularity";

export type GoalTimeRange = "3m" | "6m" | "12m" | "all";
export type GoalInputGranularity = "month" | "quarter" | "half_year" | "year";

export interface GoalChartPoint {
  month: string;
  cumulativeActual: number | null;
  cumulativePlanned: number | null;
  plannedMonthly: number | null;
  isFuture: boolean;
}

function sliceHistory<T>(history: T[], range: GoalTimeRange): T[] {
  if (range === "all") return history;
  const n = range === "3m" ? 3 : range === "6m" ? 6 : 12;
  return history.slice(-n);
}

/** Для графика — единая помесячная шкала (кварталы/годы разворачиваются). */
function historyAsMonthlyRows(history: GoalHistoryRow[]): GoalHistoryRow[] {
  if (history.every((r) => r.granularity === "month")) {
    return history.map((r) => ({ ...r, granularity: "month" as const }));
  }
  const slots = rowsToMonthlySlots(history);
  return slots.map((s, i) => ({
    period: defaultPeriodLabel("month", i),
    granularity: "month" as const,
    plan: s.plan,
    fact: s.fact,
  }));
}

/** Строит точки: факт + планируемые поступления до цели */
export function buildGoalChartData(
  goal: FinancialGoal,
  range: GoalTimeRange,
): GoalChartPoint[] {
  const hist = historyAsMonthlyRows(goal.history);
  const totalFact = hist.reduce((s, p) => s + p.fact, 0);
  const totalPlan = hist.reduce((s, p) => s + p.plan, 0);
  const avgMonthly =
    hist.length > 0
      ? totalPlan / hist.length || totalFact / hist.length
      : Math.max(1, (goal.target - goal.saved) / 12);

  let cumFact = 0;
  let cumPlan = 0;
  const actualPoints: GoalChartPoint[] = hist.map((p) => {
    cumFact += p.fact;
    cumPlan += p.plan;
    return {
      month: p.period,
      cumulativeActual: cumFact,
      cumulativePlanned: cumPlan,
      plannedMonthly: null,
      isFuture: false,
    };
  });

  const lastCumulative =
    actualPoints.length > 0
      ? actualPoints[actualPoints.length - 1].cumulativeActual!
      : goal.saved;

  const lastPlanned =
    actualPoints.length > 0
      ? actualPoints[actualPoints.length - 1].cumulativePlanned!
      : lastCumulative;

  const remaining = Math.max(0, goal.target - lastPlanned);
  const monthsToGoal = Math.max(1, Math.ceil(remaining / Math.max(avgMonthly, 1)));
  const futureCount =
    range === "all"
      ? Math.min(monthsToGoal, 24)
      : Math.min(monthsToGoal, range === "3m" ? 3 : range === "6m" ? 6 : 12);

  let planCum = lastPlanned;
  const futurePoints: GoalChartPoint[] = [];

  let nextMonth = hist.length ? nextPeriodLabel("month", hist[hist.length - 1]!.period) : defaultPeriodLabel("month", 0);
  for (let i = 0; i < futureCount && planCum < goal.target; i++) {
    const monthly = Math.min(avgMonthly, goal.target - planCum);
    planCum += monthly;
    futurePoints.push({
      month: nextMonth,
      cumulativeActual: null,
      cumulativePlanned: Math.min(planCum, goal.target),
      plannedMonthly: monthly,
      isFuture: true,
    });
    nextMonth = nextPeriodLabel("month", nextMonth);
  }

  if (actualPoints.length > 0 && futurePoints.length > 0) {
    const last = actualPoints[actualPoints.length - 1];
    last.cumulativePlanned = last.cumulativePlanned ?? last.cumulativeActual;
  }

  return [...sliceHistory(actualPoints, range), ...futurePoints];
}

const TARGET_DATE_FMT = new Intl.DateTimeFormat("ru-RU", {
  month: "long",
  year: "numeric",
});

/** Планируемый срок достижения цели, напр. «сентябрь 2028 г.» */
export function estimateGoalTargetDate(
  goal: FinancialGoal,
  now = new Date(),
): string | null {
  if (goal.saved >= goal.target) return null;

  const hist = historyAsMonthlyRows(goal.history);
  const totalPlan = hist.reduce((s, p) => s + p.plan, 0);
  const totalFact = hist.reduce((s, p) => s + p.fact, 0);
  const avgMonthly =
    hist.length > 0
      ? totalPlan / hist.length || totalFact / hist.length
      : Math.max(1, (goal.target - goal.saved) / 12);

  const lastPlanned =
    hist.length > 0 ? hist.reduce((s, p) => s + p.plan, 0) : goal.saved;
  const remaining = Math.max(0, goal.target - lastPlanned);
  if (remaining <= 0) return null;

  const monthsToGoal = Math.max(1, Math.ceil(remaining / Math.max(avgMonthly, 1)));
  const target = new Date(now);
  target.setMonth(target.getMonth() + monthsToGoal);
  return TARGET_DATE_FMT.format(target);
}

export function goalFromRows(
  title: string,
  target: number,
  description: string | undefined,
  rows: GoalHistoryRow[],
  existingId?: string,
): FinancialGoal | null {
  if (!title.trim()) return null;
  const history = rows.filter((r) => r.plan > 0 || r.fact > 0);
  if (history.length === 0) return null;
  const saved = history.reduce((s, r) => s + r.fact, 0);
  return {
    id: existingId ?? `goal_${Date.now()}`,
    title: title.trim(),
    saved,
    target: Math.max(target, saved),
    history,
    description: description?.trim() || undefined,
  };
}

/** Для предпросмотра графика — все строки таблицы по порядку */
export function previewGoalFromRows(
  title: string,
  target: number,
  description: string | undefined,
  rows: GoalHistoryRow[],
): FinancialGoal | null {
  if (!title.trim() || rows.length === 0) return null;
  const history = rows;
  const saved = history.reduce((s, r) => s + r.fact, 0);
  return {
    id: "preview",
    title: title.trim(),
    saved,
    target: Math.max(target, saved, 1),
    history,
    description: description?.trim() || undefined,
  };
}
