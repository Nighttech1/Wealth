import { BUDGET_MONTHS, type BudgetMonth } from "../data/budget2025";

const MONTH_NAMES_CAP = [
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

const MONTH_NAMES_LOWER = [
  "январь",
  "февраль",
  "март",
  "апрель",
  "май",
  "июнь",
  "июль",
  "август",
  "сентябрь",
  "октябрь",
  "ноябрь",
  "декабрь",
] as const;

export interface BudgetMonthContext {
  /** Фискальный год бюджета (март Y — январь Y+1) */
  fiscalYear: number;
  monthIndex: number;
  monthName: BudgetMonth;
  /** «май 2026 г.» */
  fullLabel: string;
}

/** Текущий календарный месяц для подзаголовка */
export function formatCurrentMonthLabel(date = new Date()): string {
  const m = date.getMonth();
  const y = date.getFullYear();
  return `${MONTH_NAMES_LOWER[m]} ${y} г.`;
}

/** Сопоставление даты с колонкой таблицы бюджета */
export function getCurrentBudgetContext(date = new Date()): BudgetMonthContext | null {
  const calMonth = date.getMonth();
  const calYear = date.getFullYear();
  const monthName = MONTH_NAMES_CAP[calMonth];
  const monthIndex = BUDGET_MONTHS.indexOf(monthName as BudgetMonth);
  if (monthIndex < 0) return null;

  const fiscalYear = calMonth === 0 ? calYear - 1 : calYear;
  return {
    fiscalYear,
    monthIndex,
    monthName: monthName as BudgetMonth,
    fullLabel: formatCurrentMonthLabel(date),
  };
}

/** KPI бюджета: завершённый предыдущий календарный месяц (в июне показываем май) */
export function getBudgetKpiContext(date = new Date()): BudgetMonthContext | null {
  const prev = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  const ctx = getCurrentBudgetContext(prev);
  if (!ctx) return null;
  return {
    ...ctx,
    fullLabel: formatCurrentMonthLabel(prev),
  };
}

export function isBudgetMonthInYear(monthIndex: number, fiscalYear: number, date = new Date()): boolean {
  const ctx = getCurrentBudgetContext(date);
  if (!ctx) return false;
  return ctx.fiscalYear === fiscalYear && ctx.monthIndex === monthIndex;
}
