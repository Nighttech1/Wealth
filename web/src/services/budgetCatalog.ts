import { BUDGET_MONTHS, budget2025Rows, type BudgetTableRow } from "../data/budget2025";

export type BudgetCategory = { id: string; title: string; flow: "income" | "expense"; parent_id?:string | null; customized?: boolean; inactive?: boolean };
export const catalogEndpoint = "/api/v1/director/sms/categories";
const changeKey = "wealth-operation-catalog-revision";

export function announceFinanceChange() {
  window.dispatchEvent(new Event(changeKey));
  try { localStorage.setItem(changeKey, crypto.randomUUID()); } catch { /* same-tab signal still works */ }
}

export function watchFinanceChanges(refresh: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === changeKey) refresh(); };
  window.addEventListener("wealth-synchronization", refresh);
  window.addEventListener(changeKey, refresh);
  window.addEventListener("focus", refresh);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("wealth-synchronization", refresh);
    window.removeEventListener(changeKey, refresh);
    window.removeEventListener("focus", refresh);
    window.removeEventListener("storage", onStorage);
  };
}

class CategoryWriteError extends Error {
  constructor(message:string, readonly status:number) { super(message); }
}

export async function saveBudgetCategory(title: string, flow: BudgetCategory["flow"], id?: string, existing = false, parent_id?:string) {
  const response = await fetch(catalogEndpoint + (existing ? "/" + encodeURIComponent(id!) : ""), {
    method: existing ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(existing ? { title } : { title, flow, id, parent_id }),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new CategoryWriteError(typeof detail?.detail === "string" ? detail.detail : "Не удалось сохранить категорию.", response.status);
  }
  const saved: BudgetCategory = await response.json();
  announceFinanceChange();
  return saved;
}

export type DeletedCategories = Record<string, BudgetCategory["flow"]>;

export async function deleteBudgetCategory(id: string, flow: BudgetCategory["flow"], descendants: string[]) {
  const response = await fetch(catalogEndpoint + "/" + encodeURIComponent(id), {
    method: "DELETE", headers: {"Content-Type":"application/json"}, body: JSON.stringify({flow, descendants}),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw Error(typeof data?.detail === "string" ? data.detail : "Не удалось удалить категорию");
  }
  announceFinanceChange();
}

const titleKey = (title:string) => title.normalize("NFC").trim().replace(/\s+/g," ").toLocaleLowerCase("ru");

function matchingBudgetCategory(choice:BudgetCategory, catalog:BudgetCategory[]) {
  const exact = catalog.find(c => c.id === choice.id && c.flow === choice.flow);
  if (exact) return exact;
  const title = titleKey(choice.title);
  const matches = catalog.filter(c => c.flow === choice.flow && titleKey(c.title) === title);
  return matches.length === 1 ? matches[0] : undefined;
}

export async function resolveBudgetChoice(choice:BudgetCategory, catalog:BudgetCategory[]) {
  const known = matchingBudgetCategory(choice, catalog);
  if (known) return known.id;
  try {
    return (await saveBudgetCategory(choice.title, choice.flow, choice.id)).id;
  } catch (error) {
    if (!(error instanceof CategoryWriteError) || error.status !== 409) throw error;
    // Another tab may already have registered this category under its legacy or server id.
    const result = await fetch(catalogEndpoint, {cache:"no-store"});
    if (result.ok) {
      const fresh = await result.json();
      if (!Object.hasOwn(fresh.deleted ?? {},choice.id)) {
        const registered = matchingBudgetCategory(choice, fresh.categories);
        if (registered) return registered.id;
      }
    }
    throw error;
  }
}

/** The rendered budget supplies labels, direction and order for both settings selects. */
export function budgetChoices(rows: BudgetTableRow[], catalog: BudgetCategory[]) {
  const known = new Map(catalog.map(c => [c.id, c]));
  const choices: BudgetCategory[] = [];
  const used = new Set<string>();
  let flow: BudgetCategory["flow"] | undefined;
  for (const row of rows) {
    if (row.kind === "section") {
      flow = row.id === "income" ? "income" : row.id === "expenses" ? "expense" : undefined;
      continue;
    }
    const entry = known.get(row.id);
    if (!flow || row.id.startsWith("plan-") || row.id.startsWith("portfolio:") ||
        (row.kind !== "line" && !(row.kind === "group" && entry))) continue;
    const choice = {id:row.id, title:row.label, flow};
    const id = matchingBudgetCategory(choice, catalog)?.id ?? row.id;
    if (!used.has(id)) choices.push({...choice, id});
    used.add(id);
  }
  return choices;
}

/** Apply server deletions to each saved fiscal year, including an older device's snapshot. */
export function budgetLayout(rows: BudgetTableRow[], catalog: BudgetCategory[], deleted: DeletedCategories) {
  const inactive = new Map(catalog.filter(c=>c.inactive).map(c=>[c.id,c]));
  const legacy = new Map(budget2025Rows.map(row => [row.id, row.label]));
  const confirmed = new Set(catalog.filter(c => !c.inactive).map(c => c.id));
  // Older clients persisted empty projections of the built-in catalog. Keep
  // owner values, renamed rows, notes and structural parents on restore.
  const layout = rows.filter(row => {
    const entry = inactive.get(row.id);
    const templateLabel = legacy.get(row.id);
    const isTemplate = row.label === templateLabel || row.label === entry?.title;
    return confirmed.has(row.id) || row.kind !== "line" || !isTemplate || !!row.note || row.months.some(n => n != null);
  });
  const active = catalog.filter(c=>!c.inactive);
  if (!Object.keys(deleted).length) return applyCatalog(layout, active);
  const transfers = new Map<string, (number | null)[]>();
  const kept: BudgetTableRow[] = [];
  const removedLevels: number[] = [];
  for (const row of layout) {
    while (removedLevels.length && removedLevels[removedLevels.length - 1]! >= row.indent) removedLevels.pop();
    const flow = deleted[row.id] ?? (row.id.startsWith("plan-") ? deleted[row.id.slice(5)] : undefined);
    if (!flow) {
      kept.push(removedLevels.length ? {...row, indent: row.indent - removedLevels.length} : row);
      continue;
    }
    removedLevels.push(row.indent);
    if (row.kind !== "line") continue; // Group totals are already in the children.
    const id = flow === "income" ? "inc-unmapped" : "exp-unmapped";
    const sums = transfers.get(id) ?? Array<number | null>(BUDGET_MONTHS.length).fill(null);
    row.months.forEach((value, i) => { if (value != null) sums[i] = (sums[i] ?? 0) + value; });
    transfers.set(id, sums);
  }
  const result = applyCatalog(kept, active).slice();
  for (const [id, sums] of transfers) {
    const index = result.findIndex(row => row.id === id);
    if (index < 0 || !sums.some(v => v != null)) continue;
    let target = index;
    const base = result[index]!;
    if (base.kind === "group") {
      target = result.findIndex(row => row.id === "plan-" + id);
      if (target < 0) {
        target = index + 1;
        result.splice(target, 0, {...base, id:"plan-"+id, label:"Основной план", kind:"line",
          indent:base.indent+1, months:Array<number | null>(BUDGET_MONTHS.length).fill(null)});
      }
    }
    const row = result[target]!;
    result[target] = {...row, months:row.months.map((v,i) => sums[i] == null ? v : (v ?? 0) + sums[i]!)};
  }
  return result;
}

export function applyCatalog(rows: BudgetTableRow[], catalog: BudgetCategory[]): BudgetTableRow[] {
  if (!catalog.length) return rows;
  const entries = new Map(catalog.map(entry => [entry.id, entry]));
  const ids = new Set(rows.map(row => row.id));
  const seen = new Set<string>();
  const result = rows.filter(row => !seen.has(row.id) && !!seen.add(row.id)).map(row => {
    const entry = entries.get(row.id);
    if (!entry || row.label === entry.title) return row;
    const original = budget2025Rows.find(template => template.id === row.id);
    if (!entry.customized && original && original.label !== row.label) return row;
    return { ...row, label: entry.title };
  });
  // Already-saved layouts can include the old top-level projection and the
  // original child. Coalesce only blank projections with one unambiguous child.
  for (const entry of catalog) {
    const projected = result.findIndex(r=>r.id===entry.id);
    const top=result[projected];
    if (!top || top.kind!=="line" || top.indent!==1 || top.note || top.months.some(n=>n!=null && n!==0)) continue;
    const root=result.findIndex(r=>r.id===(entry.flow==="income" ? "income" : "expenses"));
    if (root<0) continue;
    let end=root+1;
    while (end<result.length && result[end]!.indent>0) end++;
    const candidates=result.slice(root+1,end).filter(r=>r.kind==="line" && r.indent>1 &&
      !entries.has(r.id) && r.label.trim().toLowerCase()===entry.title.trim().toLowerCase());
    if (candidates.length===1) {
      result[result.indexOf(candidates[0]!)]={...candidates[0]!,id:entry.id};
      result.splice(projected,1);
    }
  }
  const missing = catalog.filter(entry=>!ids.has(entry.id));
  function insert(entry: BudgetCategory, path = new Set<string>()) {
    if (ids.has(entry.id) || path.has(entry.id)) return;
    path.add(entry.id);
    const rootId = entry.flow === "income" ? "income" : "expenses";
    const parentEntry = entry.parent_id && entries.get(entry.parent_id);
    if (parentEntry) insert(parentEntry, path);
    const root = result.findIndex(r=>r.id===rootId);
    if (root < 0) return;
    let sectionEnd = root + 1;
    while (sectionEnd < result.length && result[sectionEnd]!.indent > 0) sectionEnd++;
    // Older versions allowed the same custom line to be created separately in Settings.
    const matches = result.slice(root + 1,sectionEnd).filter(r=>r.kind==="line" &&
      !entries.has(r.id) && r.label.trim().toLowerCase()===entry.title.trim().toLowerCase());
    if (matches.length===1) {
      const index=result.indexOf(matches[0]!);
      result[index]={...matches[0]!,id:entry.id};
    } else {
      const found = result.findIndex(r=>r.id===entry.parent_id);
      const parent = found>=root && found<sectionEnd ? found : root;
      let end=parent+1;
      while (end<result.length && result[end]!.indent>result[parent]!.indent) end++;
      if (result[parent]!.kind==="line") {
        const old=result[parent]!;
        result[parent]={...old,kind:"group"};
        // Preserve an existing plan when its first child is created.
        if (old.months.some(n=>n!=null && n!==0)) {
          result.splice(end++,0,{...old,id:"plan-"+old.id,label:"Основной план",indent:old.indent+1});
        }
      }
      result.splice(end,0,{id:entry.id,label:entry.title,kind:"line",indent:result[parent]!.indent+1,
        months:Array<number|null>(BUDGET_MONTHS.length).fill(null)});
    }
    ids.add(entry.id);
  }
  missing.forEach(entry=>insert(entry));
  return result;
}
