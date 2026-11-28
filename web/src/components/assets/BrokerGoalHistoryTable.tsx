import { useState } from "react";
import { useValuation } from "../../context/ValuationContext";
import type { GoalPeriodGranularity } from "../../data/mockFinancialGoals";
import type { GoalChartPoint } from "../../utils/goalChart";
import { goalMonthId } from "../../utils/brokerGoalHistory";
import { calendarPeriodKey } from "../../utils/periodSequence";

const steps = {month: "Месяц", quarter: "Квартал", half_year: "Полгода", year: "Год"} as const;

export function BrokerGoalHistoryTable({ points }: { points: GoalChartPoint[] }) {
  const { currency, plain } = useValuation();
  const [step, setStep] = useState<GoalPeriodGranularity>("month");
  const rows = new Map<string, { plan: number | null; balance: number | null }>();
  for (const point of points) {
    const period = calendarPeriodKey(point.month, step) ?? point.month;
    const row = rows.get(period) ?? { plan: null, balance: null };
    if (point.plannedMonthly !== null) row.plan = (row.plan ?? 0) + point.plannedMonthly;
    if (point.cumulativeActual !== null) row.balance = point.cumulativeActual;
    rows.set(period, row);
  }
  return <section className="mt-5 space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">История брокерского счёта · {currency}</h3>
      <div role="group" aria-label="Период истории счёта" className="flex flex-wrap gap-1">
        {(Object.keys(steps) as GoalPeriodGranularity[]).map(key =>
          <button key={key} type="button" aria-pressed={key === step} onClick={() => setStep(key)}
            className="rounded px-2 py-1 text-xs text-slate-300 aria-pressed:bg-cyan-900">{steps[key]}</button>)}
      </div>
    </div>
    {rows.size ? <table aria-label="История брокерского счёта" className="w-full text-sm tabular-nums">
      <thead><tr><th className="text-left">Период</th><th className="text-right">План пополнений</th><th className="text-right">Остаток (факт)</th></tr></thead>
      <tbody>{[...rows].map(([period, row]) => <tr key={period} data-period={step === "month" ? goalMonthId(period) : period} className="border-t border-slate-800">
        <th className="py-2 text-left font-normal" scope="row">{period}</th>
        <td className="text-right">{plain(row.plan)}</td><td className="text-right">{plain(row.balance)}</td>
      </tr>)}</tbody>
    </table> : <p className="text-sm text-slate-400">Наблюдений по счёту пока нет.</p>}
  </section>;
}
