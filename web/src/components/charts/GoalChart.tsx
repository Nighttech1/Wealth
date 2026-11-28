import { useValuation } from "../../context/ValuationContext";
import { formatAxisTick } from "../../utils/format";
import { useMemo } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { FinancialGoal } from "../../data/mockFinancialGoals";
import { useChartAnimation } from "../../hooks/useChartAnimation";
import { buildGoalChartData, type GoalTimeRange } from "../../utils/goalChart";
import { brokerGoalHistory, goalMonthId, type GoalAccount } from "../../utils/brokerGoalHistory";
import { GoalTooltip } from "./GoalTooltip";

interface GoalChartProps {
  goal: FinancialGoal;
  timeRange: GoalTimeRange;
  account?: GoalAccount | null;
  height: number;
  /** Смена размера окна — новая отрисовка */
  remountKey: string;
  showLegend?: boolean;
}

export function GoalChart({
  goal,
  timeRange,
  height,
  remountKey,
  showLegend = true,
  account,
}: GoalChartProps) {
  const { convert } = useValuation();
  const chartData = useMemo(
    () => account === undefined ? buildGoalChartData(goal, timeRange) : brokerGoalHistory(goal, account, timeRange),
    [goal, account, timeRange],
  );

  const { chartInstanceKey, isAnimationActive } = useChartAnimation(
    remountKey,
    timeRange,
    height,
    goal.id,
  );

  const containerKey = `${chartInstanceKey}-${remountKey}-${timeRange}-${height}`;

  const lastObservation = account ? chartData.filter(point => point.cumulativeActual !== null).at(-1) : undefined;
  const pointCount = chartData.length;
  const denseLabels = pointCount > 7;
  const xInterval = pointCount <= 7 ? 0 : Math.max(1, Math.floor(pointCount / 7));
  const labelAngle = denseLabels ? -38 : pointCount > 5 ? -28 : 0;
  const bottomMargin = labelAngle !== 0 ? 52 : 12;

  const formatXTick = (value: string) => {
    const m = value.match(/^([А-Яа-яA-Za-z]+)\s+(\d{4})$/);
    if (m) return denseLabels ? m[1] : value;
    return value.length > 10 ? `${value.slice(0, 9)}…` : value;
  };

  return (
    <div style={{ width: "100%", height }} className="min-h-0"
      data-last-observed-period={lastObservation ? goalMonthId(lastObservation.month) : undefined}
      data-last-observed-amount={lastObservation?.cumulativeActual ?? undefined}>
      <ResponsiveContainer key={containerKey} width="100%" height={height}>
        <ComposedChart
          data={chartData}
          margin={{ top: 8, right: 8, left: 0, bottom: bottomMargin }}
        >
          <defs>
            <linearGradient id={`actualGrad-${containerKey}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.45} />
              <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
            </linearGradient>
            <linearGradient id={`plannedGrad-${containerKey}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#fbbf24" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#272A31" vertical={false} />
          <XAxis
            dataKey="month"
            tick={{ fill: "#94a3b8", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            interval={xInterval}
            angle={labelAngle}
            textAnchor={labelAngle ? "end" : "middle"}
            height={labelAngle ? 48 : 28}
            tickFormatter={formatXTick}
            minTickGap={denseLabels ? 4 : 12}
          />
          <YAxis
            tick={{ fill: "#64748b", fontSize: 10 }}
            tickFormatter={(v: number) => formatAxisTick(convert(v))}
            axisLine={false}
            tickLine={false}
            width={48}
            domain={[0, "auto"]}
          />
          <Tooltip content={<GoalTooltip />} />
          {showLegend && (
            <Legend
              wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
              formatter={(value) =>
                value === "cumulativeActual"
                  ? "Факт"
                  : value === "cumulativePlanned"
                    ? "Планируемые поступления"
                    : value
              }
            />
          )}
          <Area
            type="monotone"
            dataKey="cumulativePlanned"
            stroke="#fbbf24"
            strokeWidth={2}
            strokeDasharray="6 4"
            fill={`url(#plannedGrad-${containerKey})`}
            connectNulls={account === undefined}
            isAnimationActive={isAnimationActive}
            animationDuration={700}
          />
          <Area
            type="monotone"
            dataKey="cumulativeActual"
            dot={account === undefined ? false : { r: 3, fill: "#22d3ee" }}
            stroke="#22d3ee"
            strokeWidth={2.5}
            fill={`url(#actualGrad-${containerKey})`}
            connectNulls={account === undefined}
            isAnimationActive={isAnimationActive}
            animationDuration={700}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
