import { BUDGET_MONTHS, budget2025Rows, type BudgetTableRow } from "../data/budget2025";

export type BudgetCategory = { id: string; title: string; flow: "income" | "expense"; customized?: boolean };
export const catalogEndpoint = "/api/v1/director/sms/categories";
const changeKey = "wealth-operation-catalog-revision";

export function announceFinanceChange() {
  window.dispatchEvent(new Event(changeKey));
  try { localStorage.setItem(changeKey, crypto.randomUUID()); } catch { /* same-tab signal still works */ }
}

export function watchFinanceChanges(refresh: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === changeKey) refresh(); };
  window.addEventListener(changeKey, refresh);
  window.addEventListener("focus", refresh);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(changeKey, refresh);
    window.removeEventListener("focus", refresh);
    window.removeEventListener("storage", onStorage);
  };
}

export async function saveBudgetCategory(title: string, flow: BudgetCategory["flow"], id?: string, existing = false) {
  const response = await fetch(catalogEndpoint + (existing ? "/" + encodeURIComponent(id!) : ""), {
    method: existing ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(existing ? { title } : { title, flow, id }),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new Error(typeof detail?.detail === "string" ? detail.detail : "Не удалось сохранить категорию.");
  }
  const saved: BudgetCategory = await response.json();
  announceFinanceChange();
  return saved;
}

export function applyCatalog(rows: BudgetTableRow[], catalog: BudgetCategory[]): BudgetTableRow[] {
  if (!catalog.length) return rows;
  const entries = new Map(catalog.map(entry => [entry.id, entry]));
  const ids = new Set(rows.map(row => row.id));
  const result = rows.map(row => {
    const entry = entries.get(row.id);
    if (!entry || row.label === entry.title) return row;
    const original = budget2025Rows.find(template => template.id === row.id);
    if (!entry.customized && original && original.label !== row.label) return row;
    return { ...row, label: entry.title };
  });
  for (const [section, flow] of [["income", "income"], ["expenses", "expense"]] as const) {
    const root = result.findIndex(row => row.id === section);
    if (root < 0) continue;
    let end = root + 1;
    while (end < result.length && result[end]!.indent > 0) end++;
    const added = catalog.filter(entry => entry.flow === flow && !ids.has(entry.id)).map(entry => ({
      id: entry.id, label: entry.title, kind: "line" as const, indent: 1, months: Array<number|null>(BUDGET_MONTHS.length).fill(null),
    }));
    result.splice(end, 0, ...added);
  }
  return result;
}
