import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { usePortfolio } from "../context/PortfolioContext";
import type { AssetCategory, AssetItem } from "../types/asset";
import { formatRub } from "../utils/format";
import { GreenFab } from "./ui/GreenFab";
import { MoneyInput } from "./ui/MoneyInput";
import { AddAssetModal } from "./assets/AddAssetModal";
import { AssetDetailModal } from "./assets/AssetDetailModal";
import { AssetItemSideMetrics } from "./assets/AssetItemSideMetrics";
import { CategoryWidgetSettingsModal } from "./assets/CategoryWidgetSettingsModal";
import { WidgetMoveButton } from "./assets/WidgetMoveButton";
import { CategoryItemsDonut } from "./assets/CategoryItemsDonut";

import { useAssetList } from "./assets/AssetListTools";
import { stamp, type Balance } from "./assets/BankBalances";

interface AssetCategoryCardProps {
  linked: Map<string,Balance>;
  category: AssetCategory;
  widgetId: string;
}

export function AssetCategoryCard({ category, widgetId, linked }: AssetCategoryCardProps) {
  const {
    deleteCategory,
    deleteAsset,
    updateAssetValues,
    getWidgetLayout,
    setWidgetLayout,
    updateCategory,
  } = usePortfolio();
  const layout = getWidgetLayout(widgetId);
  const list = useAssetList();
  const visibleItems = list.rows(category.items, item => item.name, item => item.valueRub);
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<AssetItem | null>(null);

  const handleDeleteCategory = () => {
    const msg = `Удалить категорию «${category.title}» и все активы в ней (${category.items.length})?`;
    if (!window.confirm(msg)) return;
    deleteCategory(category.id);
  };

  const handleDeleteAsset = (item: AssetItem) => {
    if (!window.confirm(`Удалить актив «${item.name}»?`)) return;
    deleteAsset(category.id, item.id);
    if (selectedItem?.id === item.id) setSelectedItem(null);
  };

  return (
    <>
      <article
        className="glass-card group flex h-full min-h-0 w-full flex-col p-5 transition duration-300 hover:border-cyan-500/50 hover:shadow-glow-sm"
      >
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-t-2 pt-3" style={{borderColor:category.color}}>
          <h3 className="min-w-0 flex-1 text-sm font-semibold uppercase tracking-wider text-slate-300 break-words">
            {category.title}
          </h3>
          <div className="flex shrink-0 items-center gap-1">
            <div className="flex flex-col items-end gap-0.5">
              <span
                className="font-mono text-sm font-semibold text-cyan-400"
                style={{ textShadow: `0 0 12px ${category.color}55` }}
              >
                {formatRub(category.totalRub)}
              </span>
              <span className="text-xs text-slate-400">Позиций · {category.items.length}</span>
            </div>
            <button
              type="button"
              data-no-drag-scroll
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-cyan-500/15 hover:text-cyan-400"
              aria-label={`Настройки виджета ${category.title}`}
              title="Настройки виджета"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              data-no-drag-scroll
              onClick={handleDeleteCategory}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400"
              aria-label={`Удалить категорию ${category.title}`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <GreenFab size="sm" label="Добавить актив" onClick={() => setAddOpen(true)} />
            <WidgetMoveButton />
          </div>
        </div>

        {list.controls}
        {category.items.length > 0 && (
          <div className="mb-3 shrink-0 border-b border-slate-800/60 pb-3">
            <CategoryItemsDonut
              showLegend={false}
              items={category.items}
              totalRub={category.totalRub}
              accentColor={category.color}
              size={layout.donutSize ?? "small"}
            />
          </div>
        )}

        <div className="min-w-0 overflow-x-auto">
          <table aria-label={`Позиции категории ${category.title}`} className="w-full border-collapse text-sm tabular-nums">
            <thead className="border-y border-slate-700/70 text-xs text-slate-400">
              <tr>
                <th scope="col" className="py-2 pr-3 text-left font-medium">Актив</th>
                <th scope="col" className="px-2 text-right font-medium">Стоимость, ₽</th>
                <th scope="col" className="px-2 text-right font-medium">Доля</th>
                <th scope="col" className="px-2 text-left font-medium">Оценка</th>
                <th scope="col"><span className="sr-only">Действия</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {visibleItems.map(item => {
                const balance = linked.get(item.id);
                return (
                  <tr key={item.id} className="hover:bg-slate-900/60 focus-within:bg-slate-900/60">
                    <th scope="row" className="min-w-28 py-1 pr-2 text-left font-medium">
                      <button type="button" onClick={() => setSelectedItem(item)} className="min-h-8 text-left text-slate-100 underline decoration-slate-700 underline-offset-4 hover:text-cyan-300">
                        {item.name}
                      </button>
                    </th>
                    <td className="whitespace-nowrap px-2 py-1 text-right font-mono text-cyan-300">
                      {balance ? formatRub(item.valueRub) : <MoneyInput
                        value={item.valueRub || ""}
                        onValueChange={value => updateAssetValues({ [item.id]: value })}
                        className="w-28 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right text-sm"
                        aria-label={`Стоимость ${item.name}`}
                      />}
                    </td>
                    <td className="whitespace-nowrap px-2 text-right text-xs text-slate-300">
                      {category.totalRub > 0 ? (100 * item.valueRub / category.totalRub).toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + "%" : "—"}
                    </td>
                    <td className="px-2 py-1 text-xs text-slate-400">
                      {balance ? <time dateTime={balance.observed_at}>{stamp(balance.observed_at)}</time> : "Ручная оценка"}
                      <AssetItemSideMetrics item={item} />
                    </td>
                    <td className="text-right">
                      <button type="button" data-no-drag-scroll onClick={() => handleDeleteAsset(item)}
                        className="rounded p-2 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400" aria-label={`Удалить ${item.name}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!visibleItems.length && <tr><td colSpan={5} className="py-5 text-center text-xs text-slate-400">
                {category.items.length ? "Нет активов по фильтру." : "Нет активов — нажмите +"}
              </td></tr>}
            </tbody>
          </table>
        </div>
      </article>
      <AddAssetModal open={addOpen} category={category} onClose={() => setAddOpen(false)} />
      <AssetDetailModal editableKind={!!selectedItem && !linked.has(selectedItem.id)}
        item={selectedItem}
        category={category}
        onClose={() => setSelectedItem(null)}
      />
      <CategoryWidgetSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        widgetId={widgetId}
        category={category}
        layout={layout}
        title={category.title}
        showDonutSize
        onSaveLayout={(next) => setWidgetLayout(widgetId, next)}
        onSaveCategory={(patch) => updateCategory(category.id, patch)}
      />
    </>
  );
}
