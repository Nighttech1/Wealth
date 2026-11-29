import type { BudgetTableRow } from "../data/budget2025";

export const BALANCE_ROW_ID = "budget:balance";

function cloneRows(rows: BudgetTableRow[]): BudgetTableRow[] {
  return rows.map((r) => ({ ...r, months: [...r.months] }));
}

function findSectionEnd(rows: BudgetTableRow[], startIdx: number): number {
  const startIndent = rows[startIdx]!.indent;
  for (let j = startIdx + 1; j < rows.length; j++) {
    if (rows[j]!.kind === "section" && rows[j]!.indent <= startIndent) return j;
  }
  return rows.length;
}

function findGroupEnd(rows: BudgetTableRow[], startIdx: number): number {
  const startIndent = rows[startIdx]!.indent;
  for (let j = startIdx + 1; j < rows.length; j++) {
    const row = rows[j]!;
    if (row.indent <= startIndent) return j;
  }
  return rows.length;
}

function sumChildLines(
  rows: BudgetTableRow[],
  from: number,
  to: number,
  monthIndex: number,
): number | null {
  let sum = 0;
  let has = false;
  for (let i = from; i < to; i++) {
    const row = rows[i]!;
    if (row.kind !== "line") continue;
    const v = row.months[monthIndex];
    if (typeof v === "number") {
      sum += v;
      has = true;
    }
  }
  return has ? sum : null;
}

/** Пересчитывает суммы на строках group и section из подстрок line */
export function recalculateBudgetRollups(rows: BudgetTableRow[]): BudgetTableRow[] {
  const next = cloneRows(rows);

  for (let i = 0; i < next.length; i++) {
    const row = next[i]!;
    if (row.kind === "group") {
      const end = findGroupEnd(next, i);
      for (let m = 0; m < row.months.length; m++) {
        row.months[m] = sumChildLines(next, i + 1, end, m);
      }
    } else if (row.kind === "section") {
      const end = findSectionEnd(next, i);
      for (let m = 0; m < row.months.length; m++) {
        row.months[m] = sumChildLines(next, i + 1, end, m);
      }
    }
  }

  const income = next.find(row => row.id === "income");
  const expenses = next.find(row => row.id === "expenses");
  if (income && expenses) {
    const balance = next.find(row => row.id === BALANCE_ROW_ID);
    const months = income.months.map((value, i) => {
      const expense = expenses.months[i];
      return value == null && expense == null ? null : (value ?? 0) - (expense ?? 0);
    });
    if (balance) balance.months = months;
    else next.push({ id: BALANCE_ROW_ID, kind: "section", label: "Баланс", indent: 0, highlight: true, months });
  }
  return next;
}
