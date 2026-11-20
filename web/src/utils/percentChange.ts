export type ComparisonPeriod = "month" | "quarter" | "half_year" | "year";

export const COMPARISON_PERIOD_MONTHS: Record<ComparisonPeriod, number> = {
  month: 1,
  quarter: 3,
  half_year: 6,
  year: 12,
};

export const COMPARISON_PERIOD_LABELS: Record<
  ComparisonPeriod,
  { title: string; description: string }
> = {
  month: {
    title: "Месяц к месяцу",
    description: "Сравнение с предыдущим месяцем",
  },
  quarter: {
    title: "Квартал к кварталу",
    description: "Сумма за 3 месяца против предыдущих 3",
  },
  half_year: {
    title: "Полгода к полгоду",
    description: "Сумма за 6 месяцев против предыдущих 6",
  },
  year: {
    title: "Год к году",
    description: "Сумма за 12 месяцев против предыдущих 12",
  },
};

/** Точечное сравнение: значение на конец периода vs конец прошлого периода */
export function calcPointOverPeriodChange(
  series: number[],
  periodMonths: number,
): number | null {
  if (series.length <= periodMonths || periodMonths < 1) return null;
  const current = series[series.length - 1];
  const previous = series[series.length - 1 - periodMonths];
  if (previous === 0) return current === 0 ? 0 : 100;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** Суммарное сравнение за окно (доходы/расходы за квартал и т.д.) */
export function calcSumOverPeriodChange(
  series: number[],
  periodMonths: number,
): number | null {
  if (series.length < periodMonths * 2 || periodMonths < 1) return null;
  const current = sum(series.slice(-periodMonths));
  const previous = sum(series.slice(-periodMonths * 2, -periodMonths));
  if (previous === 0) return current === 0 ? 0 : 100;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

export function formatPercentChange(value: number | null): string {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}
