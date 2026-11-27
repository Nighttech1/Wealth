import { useValuation } from "../../context/ValuationContext";
import { formatAxisTick } from "../../utils/format";
import { useMemo } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { GoalHistoryRow } from "../../data/mockFinancialGoals";
import { useChartAnimation } from "../../hooks/useChartAnimation";
import {
  buildAssetSeriesChartData,
  type AssetSeriesMode,
  type GoalTimeRange,
} from "../../utils/assetChart";
import { GoalTooltip } from "./GoalTooltip";
import { MetricSeriesTooltip } from "./MetricSeriesTooltip";

interface AssetSeriesChartProps {
  rows: GoalHistoryRow[];
  timeRange: GoalTimeRange;
  height: number;
  remountKey: string;
  variant?: "area" | "line";
  lineColor?: string;
  /** period — значение за период (для фин. показателей); cumulative — накопление */
  seriesMode?: AssetSeriesMode;
  /** money | percent | number (лет, MOIC без %) */
  valueFormat?: "money" | "percent" | "number";
}

export function AssetSeriesChart({
  rows,
  timeRange,
  height,
  remountKey,
  variant = "area",
  lineColor = "#22d3ee",
  seriesMode = "cumulative",
  valueFormat = "money",
}: AssetSeriesChartProps) {
  const { convert } = useValuation();
  const chartData = useMemo(
    () => buildAssetSeriesChartData(rows, timeRange, seriesMode),
    [rows, timeRange, seriesMode],
  );

  const actualKey = seriesMode === "period" ? "periodActual" : "cumulativeActual";
  const plannedKey = seriesMode === "period" ? "periodPlanned" : "cumulativePlanned";

  const { chartInstanceKey, isAnimationActive } = useChartAnimation(
    remountKey,
    timeRange,
    height,
    rows.length,
  );
  const containerKey = `${chartInstanceKey}-${remountKey}`;

  return (
    <div style={{ width: "100%", height }} className="min-h-0">
      <ResponsiveContainer key={containerKey} width="100%" height={height}>
        <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#272A31" vertical={false} />
          <XAxis
            dataKey="month"
            tick={{ fill: "#94a3b8", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            interval={0}
          />
          <YAxis
            tick={{ fill: "#64748b", fontSize: 10 }}
            tickFormatter={(v: number) => formatAxisTick(valueFormat === "money" ? convert(v) : v)}
            width={48}
            domain={[0, "auto"]}
          />
          <Tooltip
            content={
              seriesMode === "period" ? (
                <MetricSeriesTooltip valueFormat={valueFormat} />
              ) : (
                <GoalTooltip />
              )
            }
          />
          <Legend
            wrapperStyle={{ fontSize: 10 }}
            formatter={(v) => (v === actualKey ? "Факт" : "План")}
          />
          {variant === "area" ? (
            <>
              <Area
                type="monotone"
                dataKey={plannedKey}
                stroke="#fbbf24"
                strokeWidth={2}
                strokeDasharray="6 4"
                fill="#fbbf2422"
                isAnimationActive={isAnimationActive}
                animationDuration={700}
              />
              <Area
                type="monotone"
                dataKey={actualKey}
                stroke={lineColor}
                strokeWidth={2.5}
                fill={`${lineColor}33`}
                isAnimationActive={isAnimationActive}
                animationDuration={700}
              />
            </>
          ) : (
            <>
              <Line
                type="monotone"
                dataKey={plannedKey}
                stroke="#fbbf24"
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={false}
                isAnimationActive={isAnimationActive}
                animationDuration={700}
              />
              <Line
                type="monotone"
                dataKey={actualKey}
                stroke={lineColor}
                strokeWidth={2}
                dot={false}
                isAnimationActive={isAnimationActive}
                animationDuration={700}
              />
            </>
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
