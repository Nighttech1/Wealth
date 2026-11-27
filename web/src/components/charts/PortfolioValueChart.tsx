import { useValuation } from "../../context/ValuationContext";
import { formatAxisTick } from "../../utils/format";
import { useMemo } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PortfolioValueRow } from "../../types/assetPortfolio";
import { useChartAnimation } from "../../hooks/useChartAnimation";
import { buildPortfolioValueChartData, type GoalTimeRange } from "../../utils/assetChart";
import { PortfolioValueTooltip } from "./PortfolioValueTooltip";

interface PortfolioValueChartProps {
  rows: PortfolioValueRow[];
  timeRange: GoalTimeRange;
  height: number;
  remountKey: string;
}

export function PortfolioValueChart({
  rows,
  timeRange,
  height,
  remountKey,
}: PortfolioValueChartProps) {
  const { convert } = useValuation();
  const chartData = useMemo(
    () => buildPortfolioValueChartData(rows, timeRange),
    [rows, timeRange],
  );

  const { chartInstanceKey, isAnimationActive } = useChartAnimation(
    remountKey,
    timeRange,
    height,
    rows.length,
  );

  return (
    <div style={{ width: "100%", height }} className="min-h-0">
      <ResponsiveContainer key={`${chartInstanceKey}-${remountKey}`} width="100%" height={height}>
        <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#272A31" vertical={false} />
          <XAxis dataKey="month" tick={{ fill: "#94a3b8", fontSize: 10 }} axisLine={false} tickLine={false} />
          <YAxis
            tick={{ fill: "#64748b", fontSize: 10 }}
            tickFormatter={(v: number) => formatAxisTick(convert(v))}
            width={48}
          />
          <Tooltip content={<PortfolioValueTooltip />} />
          <Legend
            wrapperStyle={{ fontSize: 10 }}
            formatter={(v) => (v === "value" ? "Стоимость" : "Пополнения (накоп.)")}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke="#22d3ee"
            strokeWidth={2.5}
            dot={false}
            isAnimationActive={isAnimationActive}
          />
          <Line
            type="monotone"
            dataKey="contributions"
            stroke="#a78bfa"
            strokeWidth={2}
            strokeDasharray="4 4"
            dot={false}
            isAnimationActive={isAnimationActive}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
