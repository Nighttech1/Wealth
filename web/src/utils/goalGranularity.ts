import {
  defaultPeriodLabel,
  type GoalHistoryRow,
  type GoalPeriodGranularity,
} from "../data/mockFinancialGoals";

const MONTHS_PER: Record<GoalPeriodGranularity, number> = {
  month: 1,
  quarter: 3,
  half_year: 6,
  year: 12,
};

interface MonthSlot {
  plan: number;
  fact: number;
}

/** Разворачивает строки таблицы в помесячные слоты (для суммирования / деления). */
export function rowsToMonthlySlots(rows: GoalHistoryRow[]): MonthSlot[] {
  const slots: MonthSlot[] = [];
  for (const row of rows) {
    const per = MONTHS_PER[row.granularity] ?? 1;
    const planPer = row.plan / per;
    const factPer = row.fact / per;
    for (let i = 0; i < per; i++) {
      slots.push({ plan: planPer, fact: factPer });
    }
  }
  return slots;
}

/** Собирает помесячные слоты в строки выбранного шага. */
export function monthlySlotsToRows(
  slots: MonthSlot[],
  granularity: GoalPeriodGranularity,
  periodStartIndex = 0,
): GoalHistoryRow[] {
  const per = MONTHS_PER[granularity];
  const rows: GoalHistoryRow[] = [];
  for (let i = 0; i < slots.length; i += per) {
    const chunk = slots.slice(i, i + per);
    if (chunk.length === 0) continue;
    const plan = chunk.reduce((s, m) => s + m.plan, 0);
    const fact = chunk.reduce((s, m) => s + m.fact, 0);
    const rowIndex = periodStartIndex + rows.length;
    rows.push({
      period: defaultPeriodLabel(granularity, rowIndex),
      granularity,
      plan: roundMoney(plan),
      fact: roundMoney(fact),
    });
  }
  return rows;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Пересчёт план/факт при смене шага (месяц ↔ квартал ↔ полгода ↔ год).
 * Грубее — суммирование; мельче — равномерное деление.
 */
export function convertGoalRows(
  rows: GoalHistoryRow[],
  fromGranularity: GoalPeriodGranularity,
  toGranularity: GoalPeriodGranularity,
): GoalHistoryRow[] {
  if (fromGranularity === toGranularity) {
    return rows.map((r) => ({ ...r, granularity: toGranularity }));
  }
  if (rows.length === 0) {
    return [emptyRow(toGranularity, 0)];
  }

  const slots = rowsToMonthlySlots(
    rows.map((r) => ({ ...r, granularity: fromGranularity })),
  );
  if (slots.length === 0) {
    return [emptyRow(toGranularity, 0)];
  }

  return monthlySlotsToRows(slots, toGranularity, 0);
}

function emptyRow(granularity: GoalPeriodGranularity, index: number): GoalHistoryRow {
  return {
    period: defaultPeriodLabel(granularity, index),
    granularity,
    plan: 0,
    fact: 0,
  };
}

export { MONTHS_PER };
