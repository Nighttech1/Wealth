import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatRub, percentOf } from "../../utils/format";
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
              <Tooltip content={<DonutTooltip />} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="mt-3 max-h-40 space-y-1.5 overflow-y-auto pr-1">
          {chartData.map((slice) => (
            <li
              key={slice.name}
              className="flex items-center justify-between gap-2 text-xs"
            >
              <span className="flex min-w-0 items-center gap-2 text-slate-400">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate">{slice.name}</span>
              </span>
              <span className="shrink-0 font-mono text-cyan-400/90">
                {slice.percent}% · {formatRub(slice.value)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
