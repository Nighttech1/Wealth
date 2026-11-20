import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  YAxis,
} from "recharts";
import { formatCompact } from "../../../utils/format";

interface ScenarioWealthChartProps {
  wealthByYear: number[];
  color: string;
  height?: number;
}

export function ScenarioWealthChart({
  wealthByYear,
  color,
  height = 72,
}: ScenarioWealthChartProps) {
  const data = wealthByYear.map((wealth, i) => ({
    year: i + 1,
    wealth,
  }));

  if (data.length === 0) return null;

  return (
    <div style={{ width: "100%", height }} className="min-h-0">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`wealth-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis hide domain={["auto", "auto"]} />
          <Tooltip
            contentStyle={{
              background: "#10131A",
              border: "1px solid #334155",
              borderRadius: 12,
              fontSize: 11,
            }}
            formatter={(v: number) => [formatCompact(v) + " ₽", "Капитал"]}
            labelFormatter={(y) => `Год ${y}`}
          />
          <Area
            type="monotone"
            dataKey="wealth"
            stroke={color}
            strokeWidth={2}
            fill={`url(#wealth-${color.replace("#", "")})`}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
