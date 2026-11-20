import type { BudgetTableRow } from "../data/budget2025";

/** Строка видна, если ни один родительский section/group не свёрнут */
export function isBudgetRowVisible(
  rows: BudgetTableRow[],
  index: number,
  collapsed: Set<string>,
): boolean {
  const row = rows[index];
  if (row.kind === "section") return true;

  let minIndent = row.indent;
  for (let i = index - 1; i >= 0; i--) {
    const prev = rows[i];
    if (prev.indent < minIndent) {
      if ((prev.kind === "section" || prev.kind === "group") && collapsed.has(prev.id)) {
        return false;
      }
      minIndent = prev.indent;
      if (prev.kind === "section") break;
    }
  }
  return true;
}

export function isBudgetRowCollapsible(row: BudgetTableRow): boolean {
  return row.kind === "section" || row.kind === "group";
}
