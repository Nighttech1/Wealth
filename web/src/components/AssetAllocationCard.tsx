import { useValuation } from "../context/ValuationContext";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { usePortfolio } from "../context/PortfolioContext";
import type { AssetCategory } from "../types/asset";
import { percentOf } from "../utils/format";
import { DonutTooltip } from "./charts/DonutTooltip";
import { CategoryWidgetSettingsModal } from "./assets/CategoryWidgetSettingsModal";



import { useAssetList } from "./assets/AssetListTools";

import { bookAllocation, type BookPortfolio } from "./assets/portfolioBook";

interface AssetAllocationCardProps {
  categories: AssetCategory[];
  portfolios?: BookPortfolio[];
  netWorthRub: number;
  widgetId?: string;
}

interface ChartSlice {
  id: string;
  items: AssetCategory["items"];
  name: string;
  value: number;
  color: string;
  percent: number;
}

export function AssetAllocationCard({
  categories,
  netWorthRub,
  portfolios,
  widgetId = "allocation",
}: AssetAllocationCardProps) {
  const {money:formatRub}=useValuation();
  const { getWidgetLayout, setWidgetLayout } = usePortfolio();
  const layout = getWidgetLayout(widgetId);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const list=useAssetList();
  const slices: ChartSlice[] = categories.map((c) => ({
    id: c.id, items: c.items, name: c.title,
    value: c.totalRub,
    color: c.color,
    percent: percentOf(c.totalRub, netWorthRub),
  }));

  const byPortfolio = portfolios?.map(p => ({p, groups: bookAllocation([p])}));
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

          </div>
        </div>
        {list.controls}
        <div className="mt-3 grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center">
          <div className="flex h-full min-h-0 flex-col justify-center">
            <div className="h-52 w-full">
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
                      <Cell key={entry.id} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<DonutTooltip formatValue={formatRub} />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 shrink-0 text-center font-mono text-xs text-slate-500">
              Категорий · {slices.length}
            </p>
          </div>
          <div className="divide-y divide-slate-700/60">
            {list.rows(slices,s=>s.name,s=>s.value).map(slice => <details key={slice.id} className="wealth-disclosure py-2">
              <summary className="cursor-pointer list-none">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-full" style={{background:slice.color}}/>{slice.name}</span>
                  <b className="shrink-0 tabular-nums">{formatRub(slice.value)}</b>
                </span>
                <span className="mt-1 block text-xs text-slate-400">{slice.percent}% · состав ({slice.items.length})</span>
              </summary>
              {byPortfolio?.map(({p, groups}) => {
                const group = groups.find(g => g.id === slice.id);
                if (!group) return null;
                return <details key={p.id} className="wealth-disclosure ml-3 border-l border-slate-700 py-1 pl-3 text-sm">
                  <summary className="cursor-pointer py-2"><span className="flex min-w-0 items-baseline justify-between gap-3"><span>{p.title} <small className="text-slate-400">· {group.items.length} поз.</small></span><b className="shrink-0 whitespace-nowrap tabular-nums">{formatRub(group.totalRub)}</b></span></summary>
                  {group.items.length ? <ul className="max-h-80 overflow-y-auto">{group.items.map(i => <li key={i.id} className="flex justify-between gap-2 py-1"><span>{i.name}</span><span className="shrink-0 whitespace-nowrap tabular-nums">{i.unpriced ? "—" : formatRub(i.valueRub)}</span></li>)}</ul> : <p>Брокер передал только общую оценку.</p>}
                </details>;
              })}
              {!byPortfolio && !slice.items.length && <p className="mt-1 text-sm text-slate-400">Брокер передал только общую оценку.</p>}
              {!byPortfolio && <ul className="mt-1 pl-4 text-sm text-slate-300">{slice.items.map(item=><li key={item.id} className="flex justify-between gap-2 py-1"><span>{item.name}</span><span>{item.unpriced ? "—" : formatRub(item.valueRub)}</span></li>)}</ul>}
            </details>)}
          </div>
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
