import type { BudgetTableRow } from "../../data/budget2025";
import type { FactRow } from "./useOperationFact";

export function operationHistoryUrl(month: string, incoming: boolean, category?: string | null) {
  const [year, number] = month.split("-").map(Number);
  const until = new Date(Date.UTC(year!, number!, 0)).toISOString().slice(0, 10);
  const query = new URLSearchParams({ since: month + "-01", until, direction: incoming ? "in" : "out" });
  if (category !== undefined) query.set("category", category ?? "uncategorized");
  return "/transactions?" + query;
}

export function bankFactLines(rows: BudgetTableRow[], facts: FactRow[]) {
  const byId = new Map(rows.map((row, i) => [row.id, i]));
  const totals = new Map<string, number>();
  const unmatched: FactRow[] = [];
  function add(id: string, amount: number) {
    totals.set(id, (totals.get(id) ?? 0) + amount);
  }
  for (const fact of facts) {
    const root = fact.incoming ? "income" : "expenses";
    add(root, fact.kopecks);
    const index = byId.get(fact.category ?? (fact.incoming ? "inc-unmapped" : "exp-unmapped"));
    if (index === undefined) {
      unmatched.push(fact);
      continue;
    }
    const row = rows[index]!;
    add(row.id, fact.kopecks);
    let depth = row.indent;
    for (let i = index - 1; depth > 1 && i >= 0; i--) {
      const parent = rows[i]!;
      if (parent.kind === "section") break;
      if (parent.indent < depth) {
        add(parent.id, fact.kopecks);
        depth = parent.indent;
      }
    }
  }
  return { totals, unmatched };
}


/** Values are stored in kopecks until the final display projection. */
export function budgetActualRows(rows:BudgetTableRow[], keys:string[], months:Record<string,FactRow[]> | undefined, through:string) {
  const columns = keys.map(month => {
    if (!months || month > through) return null;
    const {totals} = bankFactLines(rows, months[month] ?? []);
    const income = totals.get("income") ?? 0, expenses = totals.get("expenses") ?? 0;
    totals.set("income",income);
    totals.set("expenses",expenses);
    totals.set("budget:balance",income-expenses);
    return totals;
  });
  return rows.map(row => ({...row, months:columns.map(col => {
    const value = col?.get(row.id);
    return value == null ? null : value/100;
  })}));
}
