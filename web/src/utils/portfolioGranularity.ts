import {
  defaultPeriodLabel,
  type GoalPeriodGranularity,
} from "../data/mockFinancialGoals";
import {
  canonicalIndicesForDisplayPeriod,
  distributeAmount,
  distributeContributionPreservingClosedMonths,
} from "./capitalizationPlan";
import { MONTHS_PER } from "./goalGranularity";
import {
  calendarPeriodKey,
  calendarMonthPeriodLabelsForYear,
  compareMonthPeriods,
  monthPeriodsForGranularityPeriod,
  sortCalendarPeriodKeys,
} from "./periodSequence";
import { enrichPortfolioValueRows, parseMonthPeriod } from "./planFactAutomation";
import { emptyPortfolioRow, type PortfolioValueRow } from "../types/assetPortfolio";

interface PortfolioMonthSlot {
  plan: number;
  contributionPlan: number;
  period?: string;
}

function rowsToMonthlySlots(rows: PortfolioValueRow[]): PortfolioMonthSlot[] {
  const slots: PortfolioMonthSlot[] = [];
  for (const row of rows) {
    const per = MONTHS_PER[row.granularity] ?? 1;
    if (per === 1 && row.granularity === "month") {
      slots.push({
        plan: row.plan,
        contributionPlan: row.contributionPlan,
        period: row.period,
      });
      continue;
    }
    const contribParts = distributeAmount(row.contributionPlan, per);
    const monthPeriods = monthPeriodsForGranularityPeriod(row.period, row.granularity, per);
    let cumContrib = 0;
    for (let i = 0; i < per; i++) {
      cumContrib = roundMoney(cumContrib + (contribParts[i] ?? 0));
      const isLast = i === per - 1;
      slots.push({
        plan: isLast ? row.plan : cumContrib,
        contributionPlan: contribParts[i] ?? 0,
        period: monthPeriods[i],
      });
    }
  }
  return slots;
}

function monthlySlotsToRows(
  slots: PortfolioMonthSlot[],
  granularity: GoalPeriodGranularity,
): PortfolioValueRow[] {
  const monthlyRows: PortfolioValueRow[] = slots.map((s, i) => ({
    period: s.period ?? defaultPeriodLabel("month", i),
    granularity: "month",
    plan: s.plan,
    fact: 0,
    growthPlan: 0,
    growthFact: 0,
    contributionPlan: s.contributionPlan,
    contributionFact: 0,
  }));

  const enrichedMonthly = enrichPortfolioValueRows(monthlyRows);

  if (granularity === "month") {
    return enrichedMonthly;
  }

  const rows: PortfolioValueRow[] = [];
  const groups = new Map<string, PortfolioValueRow[]>();

  for (const row of enrichedMonthly) {
    const key = calendarPeriodKey(row.period, granularity);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }

  for (const key of sortCalendarPeriodKeys([...groups.keys()], granularity)) {
    const chunk = groups.get(key)!.slice().sort((a, b) => compareMonthPeriods(a.period, b.period));
    if (chunk.length === 0) continue;
    const last = chunk[chunk.length - 1]!;
    rows.push({
      period: key,
      granularity,
      plan: last.plan,
      fact: last.fact,
      growthPlan: last.growthPlan,
      growthFact: last.growthFact,
      contributionPlan: roundMoney(chunk.reduce((s, m) => s + m.contributionPlan, 0)),
      contributionFact: roundMoney(chunk.reduce((s, m) => s + m.contributionFact, 0)),
    });
  }
  return rows;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function sortPortfolioRowsByPeriod(rows: PortfolioValueRow[]): PortfolioValueRow[] {
  return [...rows].sort((a, b) => compareMonthPeriods(a.period, b.period));
}

const QUARTER_PERIOD_RE = /^Q[1-4]\s+20\d{2}$/;
const HALF_YEAR_PERIOD_RE = /^H[12]\s+20\d{2}$/;
const YEAR_PERIOD_RE = /^20\d{2}$/;

/** Подпись квартала / полугодия / года, а не календарного месяца. */
export function isAggregatedPeriodLabel(period: string): boolean {
  const p = period.trim();
  return (
    QUARTER_PERIOD_RE.test(p) || HALF_YEAR_PERIOD_RE.test(p) || YEAR_PERIOD_RE.test(p)
  );
}

/** Определяет шаг таблицы по подписям периодов (если в storage granularity сбился). */
export function inferPortfolioDisplayGranularity(
  rows: PortfolioValueRow[],
): GoalPeriodGranularity {
  if (rows.length === 0) return "month";
  const labels = rows.map((r) => r.period.trim());
  if (labels.every((p) => YEAR_PERIOD_RE.test(p))) return "year";
  if (labels.every((p) => HALF_YEAR_PERIOD_RE.test(p))) return "half_year";
  if (labels.every((p) => QUARTER_PERIOD_RE.test(p))) return "quarter";
  const stored = rows[0]!.granularity;
  return stored ?? "month";
}

/**
 * Канон должен содержать только месяцы («Янв 2026»).
 * Строки Q/H/год разворачиваются; при конфликте приоритет у явных месяцев.
 */
export function repairCanonicalMonthlyRows(
  canonicalMonthlyRows: PortfolioValueRow[],
): PortfolioValueRow[] {
  const monthLike: PortfolioValueRow[] = [];
  const aggregated: PortfolioValueRow[] = [];

  for (const row of canonicalMonthlyRows) {
    if (parseMonthPeriod(row.period)) {
      monthLike.push({ ...row, granularity: "month" });
    } else if (isAggregatedPeriodLabel(row.period)) {
      aggregated.push(row);
    }
  }

  if (aggregated.length === 0) {
    return sortPortfolioRowsByPeriod(monthLike);
  }

  const aggGran = inferPortfolioDisplayGranularity(aggregated);
  const expanded = convertPortfolioValueRows(
    aggregated.map((r) => ({ ...r, granularity: aggGran })),
    aggGran,
    "month",
  );

  const byPeriod = new Map<string, PortfolioValueRow>();
  for (const r of expanded) byPeriod.set(r.period, r);
  for (const r of monthLike) byPeriod.set(r.period, r);

  return sortPortfolioRowsByPeriod([...byPeriod.values()]);
}

/** Восстановление после localStorage: канон (месяцы) + строки для выбранного шага. */
export function normalizePortfolioRowsFromStorage(
  rows: PortfolioValueRow[],
  displayGranularity?: GoalPeriodGranularity,
): {
  canonicalMonthlyRows: PortfolioValueRow[];
  displayRows: PortfolioValueRow[];
  displayGranularity: GoalPeriodGranularity;
} {
  if (rows.length === 0) {
    return {
      canonicalMonthlyRows: [],
      displayRows: [],
      displayGranularity: "month",
    };
  }

  const hasAggLabels = rows.some((r) => isAggregatedPeriodLabel(r.period));
  const resolvedGranularity =
    displayGranularity ??
    (hasAggLabels ? inferPortfolioDisplayGranularity(rows) : rows[0]!.granularity ?? "month");

  const allMonthLabels =
    resolvedGranularity === "month" &&
    !hasAggLabels &&
    rows.every((r) => parseMonthPeriod(r.period) !== null);

  let canonical: PortfolioValueRow[];
  if (allMonthLabels) {
    canonical = repairCanonicalMonthlyRows(
      rows.map((r) => ({ ...r, granularity: "month" as const })),
    );
  } else {
    canonical = convertPortfolioValueRows(
      rows.map((r) => ({ ...r, granularity: resolvedGranularity })),
      resolvedGranularity,
      "month",
    );
    canonical = repairCanonicalMonthlyRows(canonical);
  }

  const displayRows = convertPortfolioValueRows(canonical, "month", resolvedGranularity);

  return {
    canonicalMonthlyRows: canonical,
    displayRows,
    displayGranularity: resolvedGranularity,
  };
}

/** Добавляет пустые месячные строки для отсутствующих периодов. */
export function ensureMonthPeriodsExist(
  canonicalMonthlyRows: PortfolioValueRow[],
  periods: string[],
): PortfolioValueRow[] {
  const existing = new Set(canonicalMonthlyRows.map((r) => r.period));
  const next = canonicalMonthlyRows.map((r) => ({ ...r }));
  for (const period of periods) {
    if (existing.has(period)) continue;
    next.push({
      ...emptyPortfolioRow("month", next.length),
      period,
    });
    existing.add(period);
  }
  return sortPortfolioRowsByPeriod(next);
}

/** Все месяцы календарного года в каноне (янв–дек или мар–дек для 2025). */
export function ensureFullCalendarYearMonths(
  canonicalMonthlyRows: PortfolioValueRow[],
  year: number,
): PortfolioValueRow[] {
  return ensureMonthPeriodsExist(
    canonicalMonthlyRows,
    calendarMonthPeriodLabelsForYear(year),
  );
}

/** Для каждого года в данных — полный набор месяцев. */
export function ensureAllFullYearsInCanonical(
  canonicalMonthlyRows: PortfolioValueRow[],
): PortfolioValueRow[] {
  const years = new Set<number>();
  for (const row of canonicalMonthlyRows) {
    const parsed = parseMonthPeriod(row.period);
    if (parsed) years.add(parsed.year);
  }
  let next = canonicalMonthlyRows;
  for (const year of [...years].sort((a, b) => a - b)) {
    next = ensureFullCalendarYearMonths(next, year);
  }
  return next;
}

/** Перед правкой крупного периода — все его месяцы должны быть в каноне. */
export function ensureCanonicalMonthsForDisplayPeriod(
  canonicalMonthlyRows: PortfolioValueRow[],
  displayPeriod: string,
  granularity: GoalPeriodGranularity,
): PortfolioValueRow[] {
  if (granularity === "month") {
    return ensureMonthPeriodsExist(canonicalMonthlyRows, [displayPeriod]);
  }
  if (granularity === "year") {
    const y = displayPeriod.match(/20\d{2}/);
    if (y) return ensureFullCalendarYearMonths(canonicalMonthlyRows, parseInt(y[0]!, 10));
  }
  const per = MONTHS_PER[granularity] ?? 1;
  const monthPeriods = monthPeriodsForGranularityPeriod(displayPeriod, granularity, per);
  return ensureMonthPeriodsExist(canonicalMonthlyRows, monthPeriods);
}

function emptyPortfolioRowAt(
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

/**
 * Пересчёт строк «Стоимость в портфеле» при смене шага.
 * Пополнения — сумма за период; стоимость и прирост — значения последнего месяца периода.
 * При смене масштаба без правок вызывайте только fromGranularity="month" (канон).
 * Деление по месяцам (fromGranularity≠month) — только при ручном редактировании верхней суммы.
 */
export function convertPortfolioValueRows(
  rows: PortfolioValueRow[],
  fromGranularity: GoalPeriodGranularity,
  toGranularity: GoalPeriodGranularity,
): PortfolioValueRow[] {
  if (fromGranularity === toGranularity) {
    return enrichPortfolioValueRows(
      rows.map((r) => ({ ...r, granularity: toGranularity })),
    );
  }
  if (rows.length === 0) {
    return enrichPortfolioValueRows([emptyPortfolioRowAt(toGranularity, 0)]);
  }

  const slots = rowsToMonthlySlots(
    rows.map((r) => ({ ...r, granularity: fromGranularity })),
  );
  if (slots.length === 0) {
    return enrichPortfolioValueRows([emptyPortfolioRowAt(toGranularity, 0)]);
  }

  return monthlySlotsToRows(slots, toGranularity);
}

/** Пополнения на крупном шаге → равномерно по месяцам канона; на месяце — в одну строку. */
export function applyPortfolioContributionEdit(
  canonicalMonthlyRows: PortfolioValueRow[],
  displayPeriod: string,
  granularity: GoalPeriodGranularity,
  contribution: number,
  now = new Date(),
): PortfolioValueRow[] {
  const expanded = ensureCanonicalMonthsForDisplayPeriod(
    canonicalMonthlyRows,
    displayPeriod,
    granularity,
  );
  const next = expanded.map((r) => ({ ...r, granularity: "month" as const }));
  const indices = canonicalIndicesForDisplayPeriod(next, displayPeriod, granularity);
  if (indices.length === 0) return next;
  const updated = distributeContributionPreservingClosedMonths(next, indices, contribution, now);
  return enrichPortfolioValueRows(updated, now);
}

/** Стоимость на крупном шаге → последний месяц периода в каноне. */
export function applyPortfolioPlanEdit(
  canonicalMonthlyRows: PortfolioValueRow[],
  displayPeriod: string,
  granularity: GoalPeriodGranularity,
  plan: number,
): PortfolioValueRow[] {
  const expanded = ensureCanonicalMonthsForDisplayPeriod(
    canonicalMonthlyRows,
    displayPeriod,
    granularity,
  );
  const next = expanded.map((r) => ({ ...r, granularity: "month" as const }));
  const indices = canonicalIndicesForDisplayPeriod(next, displayPeriod, granularity);
  if (indices.length === 0) return next;
  const lastIdx = indices[indices.length - 1]!;
  next[lastIdx] = { ...next[lastIdx]!, plan };
  return enrichPortfolioValueRows(next);
}

/** Удалить месяцы, входящие в отображаемый период. */
export function removePortfolioCanonicalPeriod(
  canonicalMonthlyRows: PortfolioValueRow[],
  displayPeriod: string,
  granularity: GoalPeriodGranularity,
): PortfolioValueRow[] {
  const indices = canonicalIndicesForDisplayPeriod(canonicalMonthlyRows, displayPeriod, granularity);
  if (indices.length === 0) return canonicalMonthlyRows;
  const removePeriods = new Set(indices.map((i) => canonicalMonthlyRows[i]!.period));
  return canonicalMonthlyRows.filter((r) => !removePeriods.has(r.period));
}
