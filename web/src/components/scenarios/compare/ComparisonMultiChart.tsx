import {
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { InvestmentScenario } from "../../../types/investmentScenario";
import type { SimulationResult } from "../../../types/investmentScenario";
import { useValuation } from "../../../context/ValuationContext";
import { formatAxisTick } from "../../../utils/format";

const SCENARIO_COLORS = ["#4ade80", "#a78bfa", "#22d3ee", "#fbbf24", "#f472b6", "#94a3b8"];

interface ComparisonMultiChartProps {
  scenarios: InvestmentScenario[];
  results: SimulationResult[];
  horizonYears: number;
}

export function ComparisonMultiChart({
  scenarios,
  results,
  horizonYears,
}: ComparisonMultiChartProps) {
  const fx = useValuation();
  const data = Array.from({ length: horizonYears }, (_, i) => {
    const point: Record<string, number | string> = { year: `Год ${i + 1}` };
    scenarios.forEach((s, si) => {
      point[s.id] = results[si]?.wealthByYear[i] ?? 0;
    });
    return point;
  });

  if (data.length === 0) return null;

  return (
    <section className="glass-card border border-slate-800/80 p-5 shadow-glow-sm">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Динамика чистого капитала
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Капитал на конец каждого года в {fx.currency}.
      </p>
      <div className="mt-4 h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
            <XAxis dataKey="year" tick={{ fill: "#64748b", fontSize: 11 }} />
            <YAxis
              tick={{ fill: "#64748b", fontSize: 11 }}
              tickFormatter={(v) => formatAxisTick(fx.convert(v))}
            />
            <Tooltip
              contentStyle={{
                background: "#10131A",
                border: "1px solid #334155",
                borderRadius: 12,
                fontSize: 11,
              }}
              formatter={(v: number, name: string) => {
                const scenario = scenarios.find((s) => s.id === name);
                return [fx.money(v), scenario?.name ?? name];
              }}
            />
            <Legend
              formatter={(value) => scenarios.find((s) => s.id === value)?.name ?? value}
            />
            {scenarios.map((s, i) => (
              <Line
                key={s.id}
                type="monotone"
                dataKey={s.id}
                name={s.id}
                stroke={SCENARIO_COLORS[i % SCENARIO_COLORS.length]}
                strokeWidth={2}
                dot={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
