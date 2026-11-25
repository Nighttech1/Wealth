import type { GoalPeriodGranularity } from "../data/mockFinancialGoals";
import { emptyPortfolioRow, type PortfolioValueRow } from "../types/assetPortfolio";
import { convertPortfolioValueRows } from "./portfolioGranularity";
import { enrichPortfolioValueRows, isPeriodClosedForFact } from "./planFactAutomation";
import { MONTHS_PER } from "./goalGranularity";
import { monthPeriodsForGranularityPeriod } from "./periodSequence";

const MONTH_SHORT = [
  "Янв", "Фев", "Мар", "Апр", "Май", "Июн",
  "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек",
] as const;

export interface CapitalizationInput {
  initialDeposit: number;
  monthlyDeposit: number;
  annualPercent: number;
  /** Срок в месяцах */
  termMonths: number;
  reinvestGrowth: boolean;
}

export interface CapitalizationMonth {
  period: string;
  contributionPlan: number;
  plan: number;
}

/** Параметры капитализации для автопересчёта стоимости при изменении пополнений */
export interface CapitalizationBinding {
  annualPercent: number;
  reinvestGrowth: boolean;
  lockedPeriods: string[];
  /** Исходные помесячные строки — не теряются при смене шага (месяц/год) */
  canonicalMonthlyRows: PortfolioValueRow[];
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Равномерно делит сумму без потери копеек на последней части */
export function distributeAmount(total: number, parts: number): number[] {
  if (parts <= 0) return [];
  const base = roundMoney(total / parts);
  const amounts = Array.from({ length: parts }, () => base);
  const remainder = roundMoney(total - base * parts);
  if (amounts.length > 0 && remainder !== 0) {
    amounts[amounts.length - 1] = roundMoney(amounts[amounts.length - 1]! + remainder);
  }
  return amounts;
}

/**
 * Распределить пополнение по месяцам периода: закрытые месяцы не меняются,
 * остаток (сумма − факты прошедших) делится поровну на открытые месяцы.
 */
export function distributeContributionPreservingClosedMonths(
  canonicalMonthlyRows: PortfolioValueRow[],
  indices: number[],
  totalContribution: number,
  now = new Date(),
): PortfolioValueRow[] {
  const next = canonicalMonthlyRows.map((r) => ({ ...r }));
  const openIndices: number[] = [];
  let fixedSum = 0;

  for (const ci of indices) {
    const row = next[ci]!;
    if (isPeriodClosedForFact(row.period, "month", now)) {
      // Keep the saved contribution plan fixed until an observed value exists.
      const hasFact = Boolean(row.fact || row.growthFact || row.contributionFact);
      fixedSum = roundMoney(fixedSum + (hasFact ? row.contributionFact : row.contributionPlan));
    } else {
      openIndices.push(ci);
    }
  }

  const remaining = roundMoney(totalContribution - fixedSum);
  const amounts = distributeAmount(Math.max(0, remaining), openIndices.length);
  openIndices.forEach((ci, i) => {
    next[ci] = { ...next[ci]!, contributionPlan: amounts[i] ?? 0 };
  });
  return next;
}

/** Подписи месяцев от текущего календарного месяца */
export function buildMonthPeriodLabels(from: Date, count: number): string[] {
  const labels: string[] = [];
  let y = from.getFullYear();
  let m = from.getMonth();
  for (let i = 0; i < count; i++) {
    labels.push(`${MONTH_SHORT[m]} ${y}`);
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
  return labels;
}

/** Расчёт помесячного плана стоимости и пополнений */
export function computeCapitalizationSchedule(
  input: CapitalizationInput,
  now = new Date(),
): CapitalizationMonth[] {
  const {
    initialDeposit,
    monthlyDeposit,
    annualPercent,
    termMonths,
    reinvestGrowth,
  } = input;

  if (termMonths <= 0) return [];

  const monthlyRate = annualPercent / 12 / 100;
  const periods = buildMonthPeriodLabels(now, termMonths);
  const schedule: CapitalizationMonth[] = [];

  let carry = 0;

  for (let i = 0; i < termMonths; i++) {
    const contribution = roundMoney(
      (i === 0 ? initialDeposit : 0) + monthlyDeposit,
    );

    if (reinvestGrowth) {
      carry = roundMoney((carry + contribution) * (1 + monthlyRate));
      schedule.push({
        period: periods[i]!,
        contributionPlan: contribution,
        plan: carry,
      });
    } else {
      const base = roundMoney(carry + contribution);
      const profit = roundMoney(base * monthlyRate);
      schedule.push({
        period: periods[i]!,
        contributionPlan: contribution,
        plan: roundMoney(base + profit),
      });
      carry = base;
    }
  }

  return schedule;
}

/** Применить капитализацию к строкам таблицы; при нехватке строк — добавляет новые */
export function applyCapitalizationWithCanonical(
  rows: PortfolioValueRow[],
  granularity: GoalPeriodGranularity,
  input: CapitalizationInput,
  now = new Date(),
): { rows: PortfolioValueRow[]; canonicalMonthlyRows: PortfolioValueRow[] } {
  const schedule = computeCapitalizationSchedule(input, now);
  if (schedule.length === 0) {
    return { rows, canonicalMonthlyRows: rows };
  }

  let working =
    granularity === "month"
      ? rows.map((r) => ({ ...r }))
      : convertPortfolioValueRows(rows, granularity, "month");

  const periodToIndex = new Map(working.map((r, i) => [r.period, i]));

  for (const entry of schedule) {
    let idx = periodToIndex.get(entry.period);
    if (idx === undefined) {
      idx = working.length;
      const row = emptyPortfolioRow("month", idx);
      row.period = entry.period;
      working.push(row);
      periodToIndex.set(entry.period, idx);
    }
    working[idx] = {
      ...working[idx]!,
      period: entry.period,
      granularity: "month",
      contributionPlan: entry.contributionPlan,
      plan: entry.plan,
    };
  }

  const canonicalMonthlyRows = enrichPortfolioValueRows(
    working.map((r) => ({ ...r })),
    now,
  );

  let displayRows = canonicalMonthlyRows;
  if (granularity !== "month") {
    displayRows = convertPortfolioValueRows(canonicalMonthlyRows, "month", granularity);
  }

  return {
    rows: enrichPortfolioValueRows(displayRows, now),
    canonicalMonthlyRows,
  };
}

export function applyCapitalizationToRows(
  rows: PortfolioValueRow[],
  granularity: GoalPeriodGranularity,
  input: CapitalizationInput,
  now = new Date(),
): PortfolioValueRow[] {
  return applyCapitalizationWithCanonical(rows, granularity, input, now).rows;
}

/** Пересчитать «Стоимость актива план» для строк, заполненных капитализацией */
export function recomputeCapitalizationPlans(
  rows: PortfolioValueRow[],
  binding: CapitalizationBinding,
): PortfolioValueRow[] {
  const locked = new Set(binding.lockedPeriods);
  if (locked.size === 0) return rows;

  const monthlyRate = binding.annualPercent / 12 / 100;
  const next = rows.map((r) => ({ ...r }));
  const firstLockedIdx = next.findIndex((r) => locked.has(r.period));
  if (firstLockedIdx < 0) return rows;

  let carry = firstLockedIdx > 0 ? next[firstLockedIdx - 1]!.plan : 0;

  for (let i = firstLockedIdx; i < next.length; i++) {
    const row = next[i]!;
    if (!locked.has(row.period)) break;

    const contribution = row.contributionPlan;
    if (binding.reinvestGrowth) {
      carry = roundMoney((carry + contribution) * (1 + monthlyRate));
      next[i] = { ...row, plan: carry };
    } else {
      const base = roundMoney(carry + contribution);
      const profit = roundMoney(base * monthlyRate);
      next[i] = { ...row, plan: roundMoney(base + profit) };
      carry = base;
    }
  }

  return enrichPortfolioValueRows(next);
}

/** Индексы канонических месячных строк, входящих в отображаемую строку (Q/H/год) */
export function canonicalIndicesForDisplayPeriod(
  canonicalMonthlyRows: PortfolioValueRow[],
  displayPeriod: string,
  granularity: GoalPeriodGranularity,
): number[] {
  if (granularity === "month") {
    const idx = canonicalMonthlyRows.findIndex((r) => r.period === displayPeriod);
    return idx >= 0 ? [idx] : [];
  }
  const per = MONTHS_PER[granularity] ?? 1;
  const monthPeriods = monthPeriodsForGranularityPeriod(displayPeriod, granularity, per);
  const indices: number[] = [];
  for (const mp of monthPeriods) {
    const idx = canonicalMonthlyRows.findIndex((r) => r.period === mp);
    if (idx >= 0) indices.push(idx);
  }
  return indices;
}

/** Обновить пополнения в канонических месячных строках с учётом шага (квартал → /3 месяца) */
export function applyCapitalizationContributionChange(
  canonicalMonthlyRows: PortfolioValueRow[],
  binding: CapitalizationBinding,
  displayPeriod: string,
  granularity: GoalPeriodGranularity,
  contribution: number,
  now = new Date(),
): PortfolioValueRow[] {
  const indices = canonicalIndicesForDisplayPeriod(
    canonicalMonthlyRows,
    displayPeriod,
    granularity,
  );
  if (indices.length === 0) return canonicalMonthlyRows;

  const next = distributeContributionPreservingClosedMonths(
    canonicalMonthlyRows,
    indices,
    contribution,
    now,
  );
  return recomputeCapitalizationPlans(next, binding);
}

/** Удалить строку(и) из канонического плана капитализации */
export function removeRowsFromCapitalizationBinding(
  binding: CapitalizationBinding,
  displayPeriod: string,
  granularity: GoalPeriodGranularity,
): { binding: CapitalizationBinding | null; displayRows: PortfolioValueRow[] } {
  const indices = canonicalIndicesForDisplayPeriod(
    binding.canonicalMonthlyRows,
    displayPeriod,
    granularity,
  );
  if (indices.length === 0) {
    return {
      binding,
      displayRows: convertPortfolioValueRows(binding.canonicalMonthlyRows, "month", granularity),
    };
  }

  const removePeriods = new Set(
    indices.map((i) => binding.canonicalMonthlyRows[i]!.period),
  );
  const canonicalMonthlyRows = binding.canonicalMonthlyRows.filter(
    (r) => !removePeriods.has(r.period),
  );
  const lockedPeriods = binding.lockedPeriods.filter((p) => !removePeriods.has(p));

  if (canonicalMonthlyRows.length === 0 || lockedPeriods.length === 0) {
    return { binding: null, displayRows: canonicalMonthlyRows };
  }

  const nextBinding: CapitalizationBinding = {
    ...binding,
    canonicalMonthlyRows,
    lockedPeriods,
  };
  return {
    binding: nextBinding,
    displayRows: convertPortfolioValueRows(canonicalMonthlyRows, "month", granularity),
  };
}

export function createCapitalizationBinding(
  input: CapitalizationInput,
  canonicalMonthlyRows: PortfolioValueRow[],
  now = new Date(),
): CapitalizationBinding {
  return {
    annualPercent: input.annualPercent,
    reinvestGrowth: input.reinvestGrowth,
    lockedPeriods: computeCapitalizationSchedule(input, now).map((s) => s.period),
    canonicalMonthlyRows,
  };
}

/** Строка «Стоимость план» заблокирована капитализацией */
export function isPlanLockedByCapitalization(
  period: string,
  granularity: GoalPeriodGranularity,
  binding: CapitalizationBinding,
): boolean {
  if (granularity === "month") {
    return binding.lockedPeriods.includes(period);
  }
  const indices = canonicalIndicesForDisplayPeriod(
    binding.canonicalMonthlyRows,
    period,
    granularity,
  );
  return indices.some((i) => {
    const row = binding.canonicalMonthlyRows[i];
    return row !== undefined && binding.lockedPeriods.includes(row.period);
  });
}
