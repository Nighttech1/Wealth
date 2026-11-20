import type { BudgetTableRow } from "../data/budget2025";
import { BUDGET_MONTHS } from "../data/budget2025";

const STORAGE_KEY = "finance-budget-plan-snapshots";

/** `${fiscalYear}:${monthIndex}` → rowId → значение на начало месяца */
export type PlanSnapshotStore = Record<string, Record<string, number | null>>;

export function snapshotKey(fiscalYear: number, monthIndex: number): string {
  return `${fiscalYear}:${monthIndex}`;
}

export function loadPlanSnapshots(): PlanSnapshotStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as PlanSnapshotStore;
  } catch {
    /* ignore */
  }
  return {};
}

export function savePlanSnapshots(store: PlanSnapshotStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

/** Снимок колонки месяца: значения всех строк на начало месяца */
export function captureColumnSnapshot(
  rows: BudgetTableRow[],
  monthIndex: number,
): Record<string, number | null> {
  const snap: Record<string, number | null> = {};
  for (const row of rows) {
    snap[row.id] = row.months[monthIndex] ?? null;
  }
  return snap;
}

/** Создаёт снимок плана, если его ещё нет для этого месяца */
export function ensurePlanSnapshot(
  fiscalYear: number,
  monthIndex: number,
  rows: BudgetTableRow[],
): PlanSnapshotStore {
  const store = loadPlanSnapshots();
  const key = snapshotKey(fiscalYear, monthIndex);
  if (!store[key]) {
    store[key] = captureColumnSnapshot(rows, monthIndex);
    savePlanSnapshots(store);
  }
  return store;
}

export function getPlanSnapshot(
  fiscalYear: number,
  monthIndex: number,
): Record<string, number | null> | undefined {
  return loadPlanSnapshots()[snapshotKey(fiscalYear, monthIndex)];
}

export type MonthPhase = "past" | "current" | "future";

export function getMonthPhase(
  fiscalYear: number,
  monthIndex: number,
  currentFiscalYear: number,
  currentMonthIndex: number,
): MonthPhase {
  if (fiscalYear < currentFiscalYear) return "past";
  if (fiscalYear > currentFiscalYear) return "future";
  if (monthIndex < currentMonthIndex) return "past";
  if (monthIndex > currentMonthIndex) return "future";
  return "current";
}

/** Донат «Факт» показываем только для полностью прошедших месяцев */
export function shouldShowFactDonut(phase: MonthPhase): boolean {
  return phase === "past";
}

export function monthLabel(monthIndex: number): string {
  return BUDGET_MONTHS[monthIndex] ?? "—";
}

/** Значение строки: из снимка плана или из таблицы */
export function columnValueForRow(
  row: BudgetTableRow,
  monthIndex: number,
  snapshot?: Record<string, number | null>,
): number | null {
  if (snapshot && row.id in snapshot) return snapshot[row.id] ?? null;
  return row.months[monthIndex] ?? null;
}
