import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { useValuation } from "../../context/ValuationContext";
import { percentOf } from "../../utils/format";
import { DonutTooltip } from "../charts/DonutTooltip";

interface DonutSlice {
  name: string;
  value: number;
  color: string;
}

interface AssetDynamicsDonutProps {
  slices: DonutSlice[];
  columnLabel: string;
}

export function AssetDynamicsDonut({ slices, columnLabel }: AssetDynamicsDonutProps) {
  const {money:formatRub}=useValuation();
  const total = slices.reduce((s, x) => s + x.value, 0);
  const chartData = slices.map((s) => ({
    ...s,
    percent: percentOf(s.value, total),
  }));

  return (
    <section
      className="glass-card flex h-full min-h-[320px] flex-col p-5 shadow-glow-sm"
      aria-label={`Распределение за ${columnLabel}`}
    >
      <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Распределение · {columnLabel}
      </h3>
      <div className="mt-3 flex min-h-0 flex-1 flex-col justify-center">
        <div className="h-[min(200px,40vh)] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart margin={{ top: 4, bottom: 4 }}>
              <Pie
                data={chartData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius="55%"
                outerRadius="78%"
                paddingAngle={3}
                stroke="transparent"
              >
                {chartData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip content={<DonutTooltip formatValue={formatRub} />} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul aria-label="Состав распределения" className="mt-3 grid min-w-0 gap-x-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 15rem), 1fr))" }}>
          {chartData.map((slice) => (
            <li
              key={slice.name}
              className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 border-t border-slate-800/80 py-2 text-xs"
            >
              <span className="flex min-w-0 items-baseline gap-2 text-slate-200">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="break-words [overflow-wrap:anywhere]">{slice.name}</span>
              </span>
              <span className="ml-auto flex flex-wrap justify-end gap-x-2 tabular-nums text-slate-400">
                <span>{slice.percent}%</span><strong className="whitespace-nowrap font-medium text-cyan-300">{formatRub(slice.value)}</strong>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
