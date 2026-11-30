import type {BudgetTableRow} from "../data/budget2025";

export type RowOrder = Record<string,string[]>;

export function budgetHierarchy(rows: BudgetTableRow[]) {
  const parents = new Map<string,string>();
  const children = new Map<string,BudgetTableRow[]>();
  const stack: BudgetTableRow[] = [];
  for (const row of rows) {
    while (stack.length && stack[stack.length-1].indent >= row.indent) stack.pop();
    const parent = stack.at(-1)?.id ?? "";
    parents.set(row.id, parent);
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(row);
    stack.push(row);
  }
  return {parents, children};
}

export function orderedBudgetRows(rows: BudgetTableRow[], order?: RowOrder) {
  if (!order || !Object.keys(order).length) return rows;
  const {children} = budgetHierarchy(rows);
  const result: BudgetTableRow[] = [];
  function append(parent: string) {
    const siblings = children.get(parent);
    if (!siblings) return;
    const saved = order![parent];
    if (Array.isArray(saved)) {
      const rank = new Map(saved.map((id,index) => [id,index]));
      siblings.sort((a,b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
    }
    for (const row of siblings) {
      result.push(row);
      append(row.id);
    }
  }
  append("");
  return result;
}
