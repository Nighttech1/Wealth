import { BUDGET_MONTHS, type BudgetTableRow } from "../data/budget2025";
import { recalculateBudgetRollups } from "./budgetRollups";

function cloneRows(rows: BudgetTableRow[]): BudgetTableRow[] {
  return rows.map((r) => ({ ...r, months: [...r.months] }));
}

function emptyMonths(): (number | null)[] {
  return Array<number | null>(BUDGET_MONTHS.length).fill(null);
}

export function createBudgetLineRow(label: string, indent: number): BudgetTableRow {
  return {
    id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "line",
    label,
    indent,
    months: emptyMonths(),
  };
}

export function createBudgetGroupRow(label: string, indent: number): BudgetTableRow {
  return {
    id: `group-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "group",
    label,
    indent,
    months: emptyMonths(),
  };
}

/** Последний индекс потомка (или сам parent, если детей нет) */
export function findLastDescendantIndex(rows: BudgetTableRow[], parentIdx: number): number {
  const parent = rows[parentIdx];
  if (!parent) return parentIdx;
  let last = parentIdx;
  for (let i = parentIdx + 1; i < rows.length; i++) {
    if (rows[i]!.indent <= parent.indent) break;
    last = i;
  }
  return last;
}

/** Индекс родительской group/section для строки */
export function findParentHeaderIndex(rows: BudgetTableRow[], rowIndex: number): number {
  const indent = rows[rowIndex]?.indent ?? 0;
  for (let i = rowIndex - 1; i >= 0; i--) {
    const row = rows[i]!;
    if ((row.kind === "group" || row.kind === "section") && row.indent < indent) return i;
  }
  return 0;
}

export function insertBudgetRowAt(
  rows: BudgetTableRow[],
  insertAt: number,
  newRow: BudgetTableRow,
): BudgetTableRow[] {
  const next = cloneRows(rows);
  next.splice(insertAt, 0, newRow);
  return recalculateBudgetRollups(next);
}

function countDirectChildLines(rows: BudgetTableRow[], parentIdx: number): number {
  const parent = rows[parentIdx]!;
  const targetIndent = parent.indent + 1;
  let count = 0;
  for (let i = parentIdx + 1; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.indent <= parent.indent) break;
    if (row.indent === targetIndent && row.kind === "line") count++;
  }
  return count;
}

/** Группа без подстрок снова становится обычной строкой с редактируемыми ячейками */
export function demoteEmptyGroupsToLines(rows: BudgetTableRow[]): BudgetTableRow[] {
  const next = cloneRows(rows);
  for (let i = 0; i < next.length; i++) {
    const row = next[i]!;
    if (row.kind !== "group") continue;
    if (countDirectChildLines(next, i) > 0) continue;
    next[i] = { ...row, kind: "line" };
  }
  return recalculateBudgetRollups(next);
}

export function removeBudgetRow(rows: BudgetTableRow[], rowId: string): BudgetTableRow[] {
  const idx = rows.findIndex((r) => r.id === rowId);
  if (idx < 0) return rows;
  const row = rows[idx]!;
  if (row.kind === "section") {
    throw new Error("Нельзя удалить раздел верхнего уровня");
  }

  let end = idx + 1;
  if (row.kind === "group") {
    const startIndent = row.indent;
    while (end < rows.length) {
      const next = rows[end]!;
      if ((next.kind === "group" || next.kind === "section") && next.indent <= startIndent) break;
      end++;
    }
  }

  const next = cloneRows(rows);
  next.splice(idx, end - idx);
  return demoteEmptyGroupsToLines(next);
}

export function renameBudgetRow(
  rows: BudgetTableRow[],
  rowId: string,
  label: string,
): BudgetTableRow[] {
  const trimmed = label.trim();
  if (!trimmed) {
    throw new Error("Название не может быть пустым");
  }
  const idx = rows.findIndex((r) => r.id === rowId);
  if (idx < 0) return rows;
  if (rows[idx]!.kind === "section") {
    throw new Error("Нельзя переименовать корневой раздел");
  }
  return rows.map((r) => (r.id === rowId ? { ...r, label: trimmed } : r));
}

/** Добавляет строку-потомок в конец блока родителя */
export function addLineUnderRow(rows: BudgetTableRow[], parentRowId: string, label: string): BudgetTableRow[] {
  const parentIdx = rows.findIndex((r) => r.id === parentRowId);
  if (parentIdx < 0) return rows;
  const parent = rows[parentIdx]!;
  const line = createBudgetLineRow(label, parent.indent + 1);
  const insertAt = findLastDescendantIndex(rows, parentIdx) + 1;
  return insertBudgetRowAt(rows, insertAt, line);
}

/**
 * Добавляет подстроку. Если родитель — обычная line, превращает её в group
 * с автоматическим пересчётом сумм из подстрок.
 */
export function addSubLineUnderRow(
  rows: BudgetTableRow[],
  parentRowId: string,
  label = "Новая строка",
): BudgetTableRow[] {
  const parentIdx = rows.findIndex((r) => r.id === parentRowId);
  if (parentIdx < 0) return rows;
  const parent = rows[parentIdx]!;

  if (parent.kind === "section") {
    return addLineUnderRow(rows, parentRowId, label);
  }

  const next = cloneRows(rows);
  let workingParent = next[parentIdx]!;

  if (workingParent.kind === "line") {
    next[parentIdx] = {
      ...workingParent,
      kind: "group",
      months: emptyMonths(),
    };
    workingParent = next[parentIdx]!;
  }

  const child = createBudgetLineRow(label, workingParent.indent + 1);
  const insertAt = findLastDescendantIndex(next, parentIdx) + 1;
  next.splice(insertAt, 0, child);
  return recalculateBudgetRollups(next);
}

/** @deprecated Используйте addSubLineUnderRow — отдельные группы через UI больше не создаются */
export function addGroupUnderRow(rows: BudgetTableRow[], parentRowId: string, label: string): BudgetTableRow[] {
  return addSubLineUnderRow(rows, parentRowId, label);
}

export function rowHasEditableCells(row: BudgetTableRow): boolean {
  return row.kind === "line";
}

export function rowCanHaveSubLines(row: BudgetTableRow): boolean {
  return row.kind === "section" || row.kind === "group" || row.kind === "line";
}

export function rowCanRename(row: BudgetTableRow): boolean {
  return row.kind === "line" || row.kind === "group";
}
