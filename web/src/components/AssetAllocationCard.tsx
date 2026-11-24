import { useState } from "react";
import { Pencil } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { usePortfolio } from "../context/PortfolioContext";
import type { AssetCategory } from "../types/asset";
import { formatRub, percentOf } from "../utils/format";
import { DonutTooltip } from "./charts/DonutTooltip";
import { CategoryWidgetSettingsModal } from "./assets/CategoryWidgetSettingsModal";
import { WidgetMoveButton } from "./assets/WidgetMoveButton";
import { DragScrollArea } from "./ui/DragScrollArea";

import { useAssetList } from "./assets/AssetListTools";

interface AssetAllocationCardProps {
  categories: AssetCategory[];
  netWorthRub: number;
  widgetId?: string;
}

interface ChartSlice {
  name: string;
  value: number;
  color: string;
  percent: number;
}

export function AssetAllocationCard({
  categories,
  netWorthRub,
  widgetId = "allocation",
}: AssetAllocationCardProps) {
  const { getWidgetLayout, setWidgetLayout } = usePortfolio();
  const layout = getWidgetLayout(widgetId);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const list=useAssetList();
  const slices: ChartSlice[] = categories.map((c) => ({
    name: c.title,
    value: c.totalRub,
    color: c.color,
    percent: percentOf(c.totalRub, netWorthRub),
  }));

  return (
    <>
      <section
        className="glass-card flex h-full min-h-0 w-full flex-col p-5 md:p-6 shadow-glow-sm"
        aria-label="Распределение активов"
      >
        <div className="flex shrink-0 items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
            Распределение активов
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-no-drag-scroll
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-cyan-500/15 hover:text-cyan-400"
              aria-label="Настройки виджета распределения"
              title="Настройки виджета"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <WidgetMoveButton />
          </div>
        </div>
        {list.controls}
        <div className="mt-3 grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center">
          <div className="flex h-full min-h-0 flex-col justify-center">
            <div className="h-[min(200px,100%)] min-h-[160px] w-full flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart margin={{ top: 4, bottom: 4 }}>
                  <Pie
                    data={slices}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius="55%"
                    outerRadius="78%"
                    paddingAngle={3}
                    stroke="transparent"
                  >
                    {slices.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<DonutTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 shrink-0 text-center font-mono text-xs text-slate-500">
              Категорий · {slices.length}
            </p>
          </div>
          <DragScrollArea
            axis="y"
            role="list"
            className="flex min-h-0 max-h-full flex-col gap-2 pr-1"
          >
            {list.rows(slices,s=>s.name,s=>s.value).map((slice) => (
              <div
                key={slice.name}
                role="listitem"
                className="flex shrink-0 items-start justify-between gap-4 rounded-xl border border-slate-800/60 bg-slate-950/30 px-3 py-3"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <span
                    className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: slice.color }}
                    aria-hidden
                  />
                  <span className="text-sm leading-snug text-slate-300 break-words">
                    {slice.name}
                  </span>
                </div>
                <div className="shrink-0 text-right leading-tight">
                  <p className="font-mono text-xs text-cyan-400">{slice.percent}%</p>
                  <p className="mt-0.5 font-mono text-xs text-slate-500">
                    {formatRub(slice.value)}
                  </p>
                </div>
              </div>
            ))}
          </DragScrollArea>
        </div>
      </section>
      <CategoryWidgetSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        widgetId={widgetId}
        layout={layout}
        title="Распределение активов"
        onSaveLayout={(next) => setWidgetLayout(widgetId, next)}
      />
    </>
  );
}
