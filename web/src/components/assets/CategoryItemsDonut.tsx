import { useValuation } from "../../context/ValuationContext";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { AssetItem } from "../../types/asset";
import type { DonutSize } from "../../types/widgetLayout";
import { percentOf } from "../../utils/format";
import { DonutTooltip } from "../charts/DonutTooltip";

interface CategoryItemsDonutProps {
  items: AssetItem[];
  totalRub: number;
  accentColor: string;
  /** @deprecated используйте size */
  compact?: boolean;
  showLegend?: boolean;
  size?: DonutSize;
}

const SIZE_PRESETS: Record<
  DonutSize,
  { height: number; donutCol: string; textClass: string }
> = {
  small: { height: 100, donutCol: "88px", textClass: "text-xs" },
  medium: { height: 180, donutCol: "140px", textClass: "text-xs" },
  large: { height: 270, donutCol: "210px", textClass: "text-xs" },
};

export function CategoryItemsDonut({
  items,
  totalRub,
  accentColor,
  compact = false,
  showLegend = true,
  size,
}: CategoryItemsDonutProps) {
  const { money } = useValuation();
  const resolvedSize: DonutSize = size ?? (compact ? "small" : "medium");
  const preset = SIZE_PRESETS[resolvedSize];

  const slices = items
    .filter((i) => i.valueRub > 0)
    .map((item, idx) => ({
      name: item.name,
      value: item.valueRub,
      color: shade(accentColor, idx),
      percent: percentOf(item.valueRub, totalRub),
    }));

  if (slices.length === 0) {
    return (
      <p className="py-4 text-center text-xs text-slate-600">Нет позиций для диаграммы</p>
    );
  }

  return (
    <div
      className="grid items-center gap-2"
      style={{ gridTemplateColumns: `${preset.donutCol} 1fr` }}
    >
      <div style={{ height: preset.height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="52%"
              outerRadius="88%"
              paddingAngle={2}
              stroke="transparent"
            >
              {slices.map((s) => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Pie>
            <Tooltip content={<DonutTooltip formatValue={money} />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      {showLegend ? <ul className="min-w-0 space-y-1">
        {slices.map((s) => (
          <li
            key={s.name}
            className={`flex items-start justify-between gap-1 ${preset.textClass}`}
          >
            <span className="flex min-w-0 items-start gap-1 text-slate-400">
              <span
                className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              <span className="break-words">{s.name}</span>
            </span>
            <span className="shrink-0 font-mono text-slate-500">{s.percent}%</span>
          </li>
        ))}
      </ul> : <div className="min-w-0"><p className="text-xs text-slate-400">Крупнейшая позиция</p><strong className="break-words text-sm">{slices.reduce((a,b)=>a.value >= b.value ? a : b).name}</strong></div>}
    </div>
  );
}

function shade(base: string, index: number): string {
  const palette = ["", "cc", "99", "66", "44"];
  const suffix = palette[index % palette.length] ?? "";
  if (base.startsWith("#") && base.length === 7 && suffix) {
    return `${base}${suffix}`;
  }
  return base;
}
