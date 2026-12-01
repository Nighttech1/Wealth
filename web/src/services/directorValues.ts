import { watchFinanceChanges } from "./budgetCatalog";
import { useSyncExternalStore } from "react";
import { goalCalendarRows } from "../utils/goalCalendarRows";
import type { GoalHistoryRow } from "../data/mockFinancialGoals";

export type DirectorValue = {
  scope: "budget" | "goal" | "value" | "profit";
  target: string;
  month: string;
  metric: "plan" | "fact" | "contributionPlan" | "contributionFact";
  amount: number;
  cleared?: boolean;
};
const listeners = new Set<() => void>();
let values: DirectorValue[] = [];
let timer: ReturnType<typeof setInterval> | undefined;
let request: AbortController | undefined;
let stopWatching: (() => void) | undefined;
async function refresh() {
  request?.abort();
  const active = request = new AbortController();
  try {
    const res = await fetch("/api/v1/director/period-values", {cache: "no-store", signal: active.signal});
    if (!res.ok) return;
    const data = await res.json();
    if (active.signal.aborted || !Array.isArray(data.items) || JSON.stringify(data.items) === JSON.stringify(values)) return;
    values = data.items;
    listeners.forEach(notify => notify());
  } catch { /* Retain the last confirmed values while offline. */ }
}
const planSignal = "wealth-budget-plan-saved";

export function planRecord(target: string, month: string) {
  return values.find(v => v.scope === "budget" && v.metric === "plan" && v.target === target && v.month === month);
}

export async function savePlanCell(target: string, month: string, amount: number | null, previous: number | null) {
  const response = await fetch("/api/v1/director/budget-plan", {
    method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target, month, amount, previous }),
  });
  if (!response.ok) {
    if (response.status === 409) await refresh();
    const data = await response.json().catch(() => null);
    throw Error(typeof data?.detail === "string" ? data.detail : "Не удалось сохранить план.");
  }
  const record: DirectorValue = await response.json();
  // A read started before this write may still carry the previous value.
  request?.abort();
  const old = planRecord(target, month);
  values = [...values.filter(entry => entry !== old), record];
  listeners.forEach(notify => notify());
  void refresh();
  try { localStorage.setItem(planSignal, crypto.randomUUID()); } catch { /* Polling still refreshes other devices. */ }
}
function onPlanStorage(event: StorageEvent) {
  if (event.key === planSignal) void refresh();
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    void refresh();
    timer = setInterval(refresh, 45000);
    stopWatching = watchFinanceChanges(refresh);
    window.addEventListener("storage", onPlanStorage);
  }
  return () => {
    listeners.delete(notify);
    if (!listeners.size) {
      clearInterval(timer);
      request?.abort();
      stopWatching?.();
      window.removeEventListener("storage", onPlanStorage);
    }
  };
}
export const directorValues = () => values;
export const useDirectorValues = () => useSyncExternalStore(subscribe, directorValues);
const months = ["Янв","Фев","Мар","Апр","Май","Июн","Июл","Авг","Сен","Окт","Ноя","Дек"];
function periodKey(label: string) {
  const year = label.match(/20\d{2}/)?.[0];
  const month = months.findIndex(m => label.slice(0,3).toLowerCase() === m.toLowerCase());
  return year && month >= 0 ? year + "-" + String(month+1).padStart(2,"0") : label;
}
export function mergePeriods<T extends GoalHistoryRow>(source: T[], entries: DirectorValue[], blank: T): T[] {
  if (!entries.length) return source;
  const normalized = entries[0]?.scope === "goal" || entries[0]?.scope === "profit"
    ? goalCalendarRows(source, "month").map(row=>({...blank,...row})) : source;
  const byMonth = new Map(normalized.map(row => [periodKey(row.period),row]));
  for (const entry of entries) {
    const period = months[Number(entry.month.slice(5))-1] + " " + entry.month.slice(0,4);
    const row = byMonth.get(entry.month) ?? {...blank, period};
    byMonth.set(entry.month, {...row, [entry.metric]: entry.amount});
  }
  return [...byMonth.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,row])=>row);
}
