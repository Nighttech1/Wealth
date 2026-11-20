import type { GoalPeriodGranularity } from "../data/mockFinancialGoals";
import { defaultPeriodLabel } from "../data/mockFinancialGoals";
import { parseMonthPeriod } from "./planFactAutomation";
import { ASSET_DYNAMICS_START_YEAR } from "./calendarMonths";

const MONTH_SHORT = [
  "Янв", "Фев", "Мар", "Апр", "Май", "Июн",
  "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек",
] as const;

/** Следующий период после текущей подписи строки */
export function nextPeriodLabel(
  granularity: GoalPeriodGranularity,
  currentPeriod: string,
): string {
  switch (granularity) {
    case "year": {
      const y = currentPeriod.match(/20\d{2}/);
      const year = y ? parseInt(y[0]!, 10) : new Date().getFullYear();
      return String(year + 1);
    }
    case "half_year": {
      const m = currentPeriod.match(/H([12])\s+(20\d{2})/);
      if (!m) return defaultPeriodLabel("half_year", 1);
      const half = Number(m[1]);
      const year = Number(m[2]);
      if (half === 1) return `H2 ${year}`;
      return `H1 ${year + 1}`;
    }
    case "quarter": {
      const m = currentPeriod.match(/Q([1-4])\s+(20\d{2})/);
      if (!m) return defaultPeriodLabel("quarter", 1);
      const q = Number(m[1]);
      const year = Number(m[2]);
      if (q < 4) return `Q${q + 1} ${year}`;
      return `Q1 ${year + 1}`;
    }
    default: {
      const parsed = parseMonthPeriod(currentPeriod);
      if (!parsed) return defaultPeriodLabel("month", 1);
      let month = parsed.month + 1;
      let year = parsed.year;
      if (month > 11) {
        month = 0;
        year += 1;
      }
      return `${MONTH_SHORT[month]} ${year}`;
    }
  }
}

/** Первый месяц периода (для разбиения квартала/года на месяцы) */
export function monthPeriodsForGranularityPeriod(
  period: string,
  granularity: GoalPeriodGranularity,
  count: number,
): string[] {
  if (granularity === "month") return [period];

  let startYear = new Date().getFullYear();
  let startMonth = 0;

  if (granularity === "year") {
    const y = period.match(/20\d{2}/);
    if (y) startYear = parseInt(y[0]!, 10);
    startMonth = 0;
  } else if (granularity === "quarter") {
    const m = period.match(/Q([1-4])\s+(20\d{2})/);
    if (m) {
      startYear = Number(m[2]);
      startMonth = (Number(m[1]) - 1) * 3;
    }
  } else if (granularity === "half_year") {
    const m = period.match(/H([12])\s+(20\d{2})/);
    if (m) {
      startYear = Number(m[2]);
      startMonth = Number(m[1]) === 1 ? 0 : 6;
    }
  }

  const labels: string[] = [];
  let y = startYear;
  let mo = startMonth;
  for (let i = 0; i < count; i++) {
    labels.push(`${MONTH_SHORT[mo]} ${y}`);
    mo += 1;
    if (mo > 11) {
      mo = 0;
      y += 1;
    }
  }
  return labels;
}

/** Ключ календарного периода для месяца (Q1 2026, H2 2026, 2026) */
export function calendarPeriodKey(
  monthPeriod: string,
  granularity: GoalPeriodGranularity,
): string | null {
  const parsed = parseMonthPeriod(monthPeriod);
  if (!parsed) return null;
  if (granularity === "quarter") {
    return `Q${Math.floor(parsed.month / 3) + 1} ${parsed.year}`;
  }
  if (granularity === "half_year") {
    return `H${parsed.month < 6 ? 1 : 2} ${parsed.year}`;
  }
  if (granularity === "year") {
    return String(parsed.year);
  }
  return monthPeriod;
}

function calendarPeriodSortOrder(key: string, granularity: GoalPeriodGranularity): number {
  if (granularity === "year") return parseInt(key, 10) * 12;
  const half = key.match(/H([12])\s+(20\d{2})/);
  if (half) return Number(half[2]) * 12 + (Number(half[1]) === 1 ? 0 : 6);
  const quarter = key.match(/Q([1-4])\s+(20\d{2})/);
  if (quarter) return Number(quarter[2]) * 12 + (Number(quarter[1]) - 1) * 3;
  const month = parseMonthPeriod(key);
  if (month) return month.year * 12 + month.month;
  return 0;
}

export function sortCalendarPeriodKeys(
  keys: string[],
  granularity: GoalPeriodGranularity,
): string[] {
  return [...keys].sort(
    (a, b) => calendarPeriodSortOrder(a, granularity) - calendarPeriodSortOrder(b, granularity),
  );
}

export function compareMonthPeriods(a: string, b: string): number {
  const pa = parseMonthPeriod(a);
  const pb = parseMonthPeriod(b);
  if (!pa || !pb) return 0;
  return pa.year * 12 + pa.month - (pb.year * 12 + pb.month);
}

/** Все календарные месяцы года (2025 — с марта). */
export function calendarMonthPeriodLabelsForYear(
  year: number,
  startYear = ASSET_DYNAMICS_START_YEAR,
): string[] {
  const mStart = year === startYear ? 2 : 0;
  const labels: string[] = [];
  for (let m = mStart; m <= 11; m++) {
    labels.push(`${MONTH_SHORT[m]} ${year}`);
  }
  return labels;
}
