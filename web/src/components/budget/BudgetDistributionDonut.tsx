import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatRub, percentOf } from "../../utils/format";
import type { BudgetDonutSlice } from "../../utils/budgetDistribution";
import { DonutTooltip } from "../charts/DonutTooltip";

interface BudgetDistributionDonutProps {
  slices: BudgetDonutSlice[];
  monthLabel: string;
  total: number;
}

export function BudgetDistributionDonut({
  slices,
  monthLabel,
  total,
}: BudgetDistributionDonutProps) {
  const chartData = slices.map((s) => ({
    ...s,
    percent: percentOf(s.value, total || slices.reduce((a, b) => a + b.value, 0)),
  }));

  return (
    <section
      className="glass-card flex flex-col p-5 md:p-6 shadow-glow-sm"
      aria-label={`Распределение бюджета · ${monthLabel}`}
    >
      <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Распределение расходов
      </h2>
      <p className="mt-1 text-xs text-slate-500">{monthLabel} · по строкам таблицы бюджета</p>
      <p className="mt-2 font-mono text-lg text-rose-300">{formatRub(total)}</p>
      <div className="mt-3 h-[min(200px,36vh)] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="52%"
              outerRadius="78%"
              paddingAngle={2}
              stroke="transparent"
            >
              {chartData.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip content={<DonutTooltip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-3 max-h-48 space-y-1.5 overflow-y-auto">
        {chartData.map((slice) => (
          <li key={slice.name} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-2 text-slate-400">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: slice.color }}
              />
              <span className="truncate">{slice.name}</span>
            </span>
            <span className="shrink-0 font-mono text-slate-500">
              {slice.percent}% · {formatRub(slice.value)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
