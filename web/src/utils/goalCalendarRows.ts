import type { GoalHistoryRow, GoalPeriodGranularity } from "../data/mockFinancialGoals";
import { MONTHS_PER } from "./goalGranularity";
import { calendarPeriodKey, monthPeriodsForGranularityPeriod } from "./periodSequence";
import { parseMonthPeriod } from "./planFactAutomation";

/** Group cash flows by their actual calendar labels, preserving cents when splitting a period. */
export function goalCalendarRows(rows: GoalHistoryRow[], step: GoalPeriodGranularity): GoalHistoryRow[] {
  const grouped = new Map<string, GoalHistoryRow>();
  for (const row of rows) {
    const labels = monthPeriodsForGranularityPeriod(row.period, row.granularity, MONTHS_PER[row.granularity]);
    const share = (amount: number, i: number) => {
      const cents = Math.round(amount * 100);
      return Math.round(cents * (i+1) / labels.length) - Math.round(cents * i / labels.length);
    };
    labels.forEach((label, index) => {
      const key = step === "month" ? label : calendarPeriodKey(label, step) ?? label;
      const entry = grouped.get(key) ?? {period:key,granularity:step,plan:0,fact:0};
      entry.plan = (Math.round(entry.plan * 100) + share(row.plan,index)) / 100;
      entry.fact = (Math.round(entry.fact * 100) + share(row.fact,index)) / 100;
      grouped.set(key,entry);
    });
  }
  const firstMonth = (row: GoalHistoryRow) => {
    const first = monthPeriodsForGranularityPeriod(row.period,step,1)[0] ?? row.period;
    const parsed = parseMonthPeriod(first);
    return parsed ? parsed.year * 12 + parsed.month : Infinity;
  };
  return [...grouped.values()].sort((a,b)=>firstMonth(a)-firstMonth(b));
}
