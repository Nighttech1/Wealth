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

export function budgetMonthKey(year: number, index: number): string {
  return index === 11 ? (year + 1) + "-01" : year + "-" + String(index + 2).padStart(2, "0");
}

function moscowMonth(date: Date): [number, number] {
  const parts = new Intl.DateTimeFormat("en", { year: "numeric", month: "numeric", timeZone: "Europe/Moscow" }).formatToParts(date);
  return [Number(parts.find(p => p.type === "year")?.value), Number(parts.find(p => p.type === "month")?.value) - 1];
}

/** Текущий календарный месяц для подзаголовка */
export function formatCurrentMonthLabel(date = new Date()): string {
  const [y, m] = moscowMonth(date);
  return `${MONTH_NAMES_LOWER[m]} ${y} г.`;
}

/** Сопоставление даты с колонкой таблицы бюджета */
export function getCurrentBudgetContext(date = new Date()): BudgetMonthContext | null {
  const [calYear, calMonth] = moscowMonth(date);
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

export const getBudgetKpiContext = getCurrentBudgetContext;

export function isBudgetMonthInYear(monthIndex: number, fiscalYear: number, date = new Date()): boolean {
  const ctx = getCurrentBudgetContext(date);
  if (!ctx) return false;
  return ctx.fiscalYear === fiscalYear && ctx.monthIndex === monthIndex;
}
