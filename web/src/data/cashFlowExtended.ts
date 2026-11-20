import type { CashFlowMonth } from "../types/budget";
import { BUDGET_MONTHS, type BudgetTableRow } from "./budget2025";

const MONTH_SHORT = [
  "Янв",
  "Фев",
  "Мар",
  "Апр",
  "Май",
  "Июн",
  "Июл",
  "Авг",
  "Сен",
  "Окт",
  "Ноя",
  "Дек",
] as const;

/** Календарный месяц для фискальной колонки бюджета */
export function fiscalMonthToDate(fiscalYear: number, monthIndex: number): Date {
  const name = BUDGET_MONTHS[monthIndex];
  const calMonthMap: Record<string, number> = {
    Март: 2,
    Апрель: 3,
    Май: 4,
    Июнь: 5,
    Июль: 6,
    Август: 7,
    Сентябрь: 8,
    Октябрь: 9,
    Ноябрь: 10,
    Декабрь: 11,
    Январь: 0,
  };
  const m = calMonthMap[name] ?? 0;
  const y = name === "Январь" ? fiscalYear + 1 : fiscalYear;
  return new Date(y, m, 1);
}

function monthLabel(d: Date): string {
  return MONTH_SHORT[d.getMonth()];
}

/** Строит хронологию cash flow из данных бюджета по всем годам */
export function buildCashFlowFromBudget(
  rowsByYear: Record<number | string, BudgetTableRow[]>,
  years: number[],
): CashFlowMonth[] {
  const points: CashFlowMonth[] = [];

  for (const year of [...years].sort((a, b) => a - b)) {
    const rows = rowsByYear[String(year)] ?? rowsByYear[year];
    if (!rows) continue;
    const incomeRow = rows.find((r) => r.id === "income");
    const expenseRow = rows.find((r) => r.id === "expenses");
    if (!incomeRow || !expenseRow) continue;

    for (let i = 0; i < BUDGET_MONTHS.length; i++) {
      const income = incomeRow.months[i];
      const expense = expenseRow.months[i];
      if (income === null && expense === null) continue;
      const inc = income ?? 0;
      const exp = expense ?? 0;
      const d = fiscalMonthToDate(year, i);
      points.push({
        month: `${monthLabel(d)} ${String(d.getFullYear()).slice(-2)}`,
        income: inc,
        expense: exp,
        netFlow: inc - exp,
      });
    }
  }

  return points;
}

/** 60 месяцев (5 лет) — запасной мок */
function buildExtendedHistory(): CashFlowMonth[] {
  const points: CashFlowMonth[] = [];
  let income = 380_000;
  let expense = 255_000;

  for (let i = 0; i < 60; i++) {
    const seasonal = 1 + 0.06 * Math.sin((i / 12) * Math.PI * 2);
    income = Math.round(income * (1.008 + (i % 3 === 0 ? 0.012 : 0)) * seasonal);
    expense = Math.round(expense * (1.005 + (i % 4 === 0 ? 0.008 : 0)) * (2 - seasonal * 0.5));
    if (i >= 54) {
      income = 430_000 + (i - 54) * 4_000;
      expense = 268_000 + (i - 54) * 2_000;
    }
    if (i === 59) {
      income = 450_000;
      expense = 280_000;
    }
    points.push({
      month: MONTH_SHORT[i % 12],
      income,
      expense,
      netFlow: income - expense,
    });
  }
  return points;
}

export const extendedCashFlowHistory = buildExtendedHistory();

export function sliceCashFlowHistory(months: number, history = extendedCashFlowHistory): CashFlowMonth[] {
  return history.slice(-months);
}

/** Cash flow только за выбранный фискальный год бюджета */
export function buildCashFlowForFiscalYear(
  fiscalYear: number,
  rowsByYear: Record<number | string, BudgetTableRow[]>,
): CashFlowMonth[] {
  return buildCashFlowFromBudget(rowsByYear, [fiscalYear]);
}

export const incomeSeries = extendedCashFlowHistory.map((p) => p.income);
export const expenseSeries = extendedCashFlowHistory.map((p) => p.expense);
export const netFlowSeries = extendedCashFlowHistory.map((p) => p.netFlow);
export const savingsRateSeries = extendedCashFlowHistory.map((p) =>
  p.income > 0 ? (p.netFlow / p.income) * 100 : 0,
);
