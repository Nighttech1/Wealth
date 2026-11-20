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

export interface CalendarMonth {
  /** YYYY-MM */
  id: string;
  label: string;
  year: number;
  month: number;
  monthName: string;
}

export const ASSET_DYNAMICS_START_YEAR = 2025;

export function calendarMonthId(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

export function parseCalendarMonthId(id: string): { year: number; month: number } | null {
  const m = id.match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  if (!Number.isFinite(year) || month < 0 || month > 11) return null;
  return { year, month };
}

/** Столбцы от startYear/март до текущего календарного месяца включительно */
export function buildCalendarMonthColumns(
  startYear = ASSET_DYNAMICS_START_YEAR,
  now = new Date(),
): CalendarMonth[] {
  const endYear = now.getFullYear();
  const endMonth = now.getMonth();
  const cols: CalendarMonth[] = [];

  for (let y = startYear; y <= endYear; y++) {
    const mStart = y === startYear ? 2 : 0;
    const mEnd = y === endYear ? endMonth : 11;
    for (let m = mStart; m <= mEnd; m++) {
      cols.push({
        id: calendarMonthId(y, m),
        label: `${MONTH_SHORT[m]} ${String(y).slice(-2)}`,
        year: y,
        month: m,
        monthName: MONTH_NAMES_CAP[m],
      });
    }
  }
  return cols;
}

export function isCurrentCalendarMonth(col: CalendarMonth, now = new Date()): boolean {
  return col.year === now.getFullYear() && col.month === now.getMonth();
}

/**
 * Все календарные месяцы выбранного года (как 12 месяцев в таблице бюджета).
 * 2025 — с марта; остальные годы — с января по декабрь.
 */
export function buildCalendarMonthColumnsForYear(
  year: number,
  startYear = ASSET_DYNAMICS_START_YEAR,
): CalendarMonth[] {
  const mStart = year === startYear ? 2 : 0;
  const cols: CalendarMonth[] = [];
  for (let m = mStart; m <= 11; m++) {
    cols.push({
      id: calendarMonthId(year, m),
      label: `${MONTH_SHORT[m]} ${String(year).slice(-2)}`,
      year,
      month: m,
      monthName: MONTH_NAMES_CAP[m],
    });
  }
  return cols;
}
