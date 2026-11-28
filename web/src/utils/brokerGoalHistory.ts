import type { Balance } from "../components/assets/BankBalances";
import type { FinancialGoal } from "../data/mockFinancialGoals";
import { goalCalendarRows } from "./goalCalendarRows";
import type { GoalChartPoint, GoalTimeRange } from "./goalChart";
import { parseMonthPeriod } from "./planFactAutomation";

export type GoalAccount = Pick<Balance, "amount" | "observed_at" | "month_ends">;

const moscowMonth = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Moscow", year: "numeric", month: "2-digit",
});
const months = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"];

export function goalMonthId(label: string) {
  const period = parseMonthPeriod(label);
  return period ? period.year + "-" + String(period.month + 1).padStart(2, "0") : label;
}

export const hasGoalYear = (row: { period: string }) => /\b20\d{2}\b/.test(row.period);

function monthIndex(id: string) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(id);
  return match ? Number(match[1]) * 12 + Number(match[2]) - 1 : null;
}

/** Account values are snapshots. Only planned contributions are additive. */
export function brokerGoalHistory(goal: FinancialGoal, account: GoalAccount | null, range: GoalTimeRange = "all"): GoalChartPoint[] {
  const balances = new Map<number, number>();
  const plans = new Map<number, number>();
  const latest = account && Number.isFinite(Date.parse(account.observed_at))
    ? monthIndex(moscowMonth.format(new Date(account.observed_at))) : null;
  if (account && latest !== null) {
    for (const [month, snapshot] of Object.entries(account.month_ends ?? {})) {
      const index = monthIndex(month);
      if (index !== null && index < latest && snapshot.amount != null && Number.isFinite(Number(snapshot.amount)))
        balances.set(index, Number(snapshot.amount));
    }
    if (account.amount != null && Number.isFinite(Number(account.amount))) balances.set(latest, Number(account.amount));
  }
  for (const row of goalCalendarRows(goal.history.filter(hasGoalYear), "month")) {
    // A legacy contribution with no year cannot be placed on a dated broker timeline.
    const period = parseMonthPeriod(row.period);
    if (period && Number.isFinite(row.plan) && row.plan !== 0) plans.set(period.year * 12 + period.month, row.plan);
  }
  const indices = [...balances.keys(), ...plans.keys()];
  if (!indices.length) return [];
  const through = latest ?? monthIndex(moscowMonth.format(new Date()))!;
  const span = range === "3m" ? 3 : range === "6m" ? 6 : range === "12m" ? 12 : null;
  const start = Math.min(...indices);
  const end = Math.max(...indices);
  const hasFuturePlan = [...plans.keys()].some(index => index > through);
  let projected = balances.get(through) ?? null;
  const points: GoalChartPoint[] = [];
  for (let index = start; index <= end; index++) {
    const plannedMonthly = plans.get(index) ?? null;
    const isFuture = index > through;
    if (isFuture && plannedMonthly !== null && projected !== null) projected += plannedMonthly;
    if (span !== null && (index <= through - span || index > through + span)) continue;
    points.push({
      month: months[index % 12] + " " + Math.floor(index / 12),
      cumulativeActual: balances.get(index) ?? null,
      cumulativePlanned: hasFuturePlan && (index === through || isFuture && plannedMonthly !== null) ? projected : null,
      plannedMonthly, isFuture,
    });
  }
  return points;
}
