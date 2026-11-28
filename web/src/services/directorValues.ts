import { useSyncExternalStore } from "react";
import { goalCalendarRows } from "../utils/goalCalendarRows";
import type { GoalHistoryRow } from "../data/mockFinancialGoals";

export type DirectorValue = {
  scope: "budget" | "goal" | "value" | "profit";
  target: string;
  month: string;
  metric: "plan" | "fact" | "contributionPlan" | "contributionFact";
  amount: number;
};
const listeners = new Set<() => void>();
let values: DirectorValue[] = [];
let timer: ReturnType<typeof setInterval> | undefined;
let request: AbortController | undefined;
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
function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    void refresh();
    timer = setInterval(refresh, 45000);
    window.addEventListener("wealth-synchronization",refresh);
    window.addEventListener("focus", refresh);
  }
  return () => {
    listeners.delete(notify);
    if (!listeners.size) {
      clearInterval(timer);
      request?.abort();
      window.removeEventListener("wealth-synchronization",refresh); window.removeEventListener("focus", refresh);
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
