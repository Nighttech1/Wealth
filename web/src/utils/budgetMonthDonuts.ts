import type { BudgetTableRow } from "../data/budget2025";
import { BUDGET_MONTHS, getBudgetTotalsForMonth, budgetPlanFact } from "../data/budget2025";
import { getCurrentBudgetContext } from "./budgetMonth";
import {
  iterSectionDirectChildren,
  type BudgetDonutSlice,
} from "./budgetDistribution";
import {
  captureColumnSnapshot,
  ensurePlanSnapshot,
  getMonthPhase,
  getPlanSnapshot,
  type MonthPhase,
} from "./budgetPlanSnapshots";

export interface BudgetSlicePair {
  name: string;
  plan: number;
  fact: number;
  color: string;
}

export interface BudgetMonthDonutData {
  monthLabel: string;
  monthIndex: number;
  phase: MonthPhase;
  income: { planTotal: number; factTotal: number; slices: BudgetSlicePair[] };
  expense: { planTotal: number; factTotal: number; slices: BudgetSlicePair[] };
}

const SLICE_COLORS = [
  "#22d3ee",
  "#4ade80",
  "#a78bfa",
  "#fbbf24",
  "#f472b6",
  "#34d399",
  "#fb923c",
  "#94a3b8",
  "#64748b",
];

function colorForLabel(label: string, index: number): string {
  const fromTemplate = [...budgetPlanFact.income.slices, ...budgetPlanFact.expense.slices].find(
    (s) => s.name === label || label.includes(s.name) || s.name.includes(label.slice(0, 8)),
  );
  return fromTemplate?.color ?? SLICE_COLORS[index % SLICE_COLORS.length]!;
}

function groupTotalFromColumn(
  rows: BudgetTableRow[],
  groupIndex: number,
  _monthIndex: number,
  valueForRow: (row: BudgetTableRow) => number | null,
): number {
  const group = rows[groupIndex];
  const direct = valueForRow(group);
  if (typeof direct === "number" && direct > 0) return direct;

  let sum = 0;
  for (let i = groupIndex + 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.kind === "section") break;
    if (row.indent <= group.indent && row.kind === "group") break;
    if (row.kind === "line" || row.kind === "group") {
      const v = valueForRow(row);
      if (typeof v === "number" && v > 0) sum += v;
    }
  }
  return sum;
}

function buildSlicesFromColumn(
  rows: BudgetTableRow[],
  monthIndex: number,
  sectionId: "income" | "expenses",
  planSnap: Record<string, number | null>,
  factSnap: Record<string, number | null>,
): BudgetSlicePair[] {
  const sectionIdx = rows.findIndex((r) => r.id === sectionId);
  if (sectionIdx < 0) return [];

  const slices: BudgetSlicePair[] = [];
  let colorIdx = 0;

  for (const { row, index } of iterSectionDirectChildren(rows, sectionIdx)) {
    const planVal =
      row.kind === "group"
        ? groupTotalFromColumn(rows, index, monthIndex, (r) => planSnap[r.id] ?? null)
        : (planSnap[row.id] ?? row.months[monthIndex] ?? 0);
    const factVal =
      row.kind === "group"
        ? groupTotalFromColumn(rows, index, monthIndex, (r) => factSnap[r.id] ?? null)
        : (factSnap[row.id] ?? row.months[monthIndex] ?? 0);
    if (planVal > 0 || factVal > 0) {
      slices.push({
        name: row.label,
        plan: planVal,
        fact: factVal,
        color: colorForLabel(row.label, colorIdx++),
      });
    }
  }

  return slices;
}

function sectionTotal(
  rows: BudgetTableRow[],
  sectionId: "income" | "expenses",
  snap: Record<string, number | null>,
): number {
  const row = rows.find((r) => r.id === sectionId);
  if (row) {
    const v = snap[row.id];
    if (typeof v === "number" && v > 0) return v;
  }

  const sectionIdx = rows.findIndex((r) => r.id === sectionId);
  if (sectionIdx < 0) return 0;

  let sum = 0;
  for (let i = sectionIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.kind === "section") break;
    if (r.kind === "line") {
      const v = snap[r.id];
      if (typeof v === "number" && v > 0) sum += v;
    }
  }
  return sum;
}

function fallbackSlices(
  section: "income" | "expenses",
  planTotal: number,
  factTotal: number,
): BudgetSlicePair[] {
  const template = section === "income" ? budgetPlanFact.income.slices : budgetPlanFact.expense.slices;
  const templateSum = template.reduce((s, x) => s + x.fact, 0) || 1;
  return template.map((s) => ({
    name: s.name,
    plan: Math.round((s.plan / templateSum) * planTotal),
    fact: Math.round((s.fact / templateSum) * factTotal),
    color: s.color,
  }));
}

export function buildBudgetMonthDonutData(
  fiscalYear: number,
  monthIndex: number,
  rows: BudgetTableRow[],
  currentFiscalYear: number,
  currentMonthIndex: number,
  monthName: string,
  useCurrentPlan = false,
): BudgetMonthDonutData {
  const phase = getMonthPhase(fiscalYear, monthIndex, currentFiscalYear, currentMonthIndex);

  const liveSnap = captureColumnSnapshot(rows, monthIndex);

  let planSnap: Record<string, number | null>;
  let factSnap: Record<string, number | null>;

  if (phase === "current") {
    ensurePlanSnapshot(fiscalYear, monthIndex, rows);
    planSnap = getPlanSnapshot(fiscalYear, monthIndex) ?? liveSnap;
    factSnap = liveSnap;
  } else if (phase === "past") {
    planSnap = getPlanSnapshot(fiscalYear, monthIndex) ?? liveSnap;
    factSnap = liveSnap;
  } else {
    planSnap = liveSnap;
    factSnap = liveSnap;
  }

  if (useCurrentPlan) planSnap = liveSnap;

  let incomeSlices = buildSlicesFromColumn(rows, monthIndex, "income", planSnap, factSnap);
  let expenseSlices = buildSlicesFromColumn(rows, monthIndex, "expenses", planSnap, factSnap);

  const incomePlanTotal = sectionTotal(rows, "income", planSnap) ||
    getBudgetTotalsForMonth(fiscalYear, monthIndex, rows.map((r) => ({
      ...r,
      months: r.months.map((_, i) => (i === monthIndex ? planSnap[r.id] ?? null : r.months[i])),
    }))).income;

  let incomeFactTotal = sectionTotal(rows, "income", factSnap) ||
    getBudgetTotalsForMonth(fiscalYear, monthIndex, rows).income;

  const expensePlanTotal = sectionTotal(rows, "expenses", planSnap) ||
    getBudgetTotalsForMonth(fiscalYear, monthIndex, rows.map((r) => ({
      ...r,
      months: r.months.map((_, i) => (i === monthIndex ? planSnap[r.id] ?? null : r.months[i])),
    }))).expense;

  let expenseFactTotal = sectionTotal(rows, "expenses", factSnap) ||
    getBudgetTotalsForMonth(fiscalYear, monthIndex, rows).expense;

  if (incomeSlices.length === 0 && (incomePlanTotal > 0 || incomeFactTotal > 0)) {
    const total = Math.max(incomePlanTotal, incomeFactTotal);
    incomeSlices = fallbackSlices("income", total, total);
  }
  if (expenseSlices.length === 0 && (expensePlanTotal > 0 || expenseFactTotal > 0)) {
    const total = Math.max(expensePlanTotal, expenseFactTotal);
    expenseSlices = fallbackSlices("expenses", total, total);
  }

  return {
    monthLabel: monthName,
    monthIndex,
    phase,
    income: {
      planTotal: incomePlanTotal,
      factTotal: incomeFactTotal,
      slices: incomeSlices,
    },
    expense: {
      planTotal: expensePlanTotal,
      factTotal: expenseFactTotal,
      slices: expenseSlices,
    },
  };
}

/** Обёртка: подставляет текущий календарный контекст для фаз past/current/future */
export function buildBudgetMonthDonutDataForContext(
  fiscalYear: number,
  monthIndex: number,
  rows: BudgetTableRow[],
  useCurrentPlan = false,
): BudgetMonthDonutData {
  const ctx = getCurrentBudgetContext();
  return buildBudgetMonthDonutData(
    fiscalYear,
    monthIndex,
    rows,
    ctx?.fiscalYear ?? fiscalYear,
    ctx?.monthIndex ?? monthIndex,
    BUDGET_MONTHS[monthIndex] ?? "—",
    useCurrentPlan,
  );
}

export function toDonutSlices(pairs: BudgetSlicePair[], mode: "plan" | "fact"): BudgetDonutSlice[] {
  return pairs
    .filter((p) => (mode === "plan" ? p.plan : p.fact) > 0)
    .map((p) => ({
      name: p.name,
      value: mode === "plan" ? p.plan : p.fact,
      color: p.color,
    }));
}
