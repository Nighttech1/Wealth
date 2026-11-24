import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { usePortfolio } from "../context/PortfolioContext";
import type { AssetCategory, AssetItem } from "../types/asset";
import { formatRub } from "../utils/format";
import { GreenFab } from "./ui/GreenFab";
import { MoneyInput } from "./ui/MoneyInput";
import { DragScrollArea } from "./ui/DragScrollArea";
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
  const list=useAssetList();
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
        <div className="mb-3 flex items-start justify-between gap-2">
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
              items={category.items}
              totalRub={category.totalRub}
              accentColor={category.color}
              size={layout.donutSize ?? "small"}
            />
          </div>
        )}

        <DragScrollArea axis="y" role="list" className="flex min-h-0 flex-1 flex-col gap-3 pr-1">
          {list.rows(category.items,i=>i.name,i=>i.valueRub).map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.id} role="listitem" className="relative flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  className="flex min-w-0 flex-1 items-start gap-3 rounded-xl border border-slate-800/60 bg-slate-950/40 p-3 text-left transition hover:border-cyan-500/40 hover:bg-slate-900/60"
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/80 text-cyan-400"
                    style={{ boxShadow: `0 0 10px ${category.color}22` }}
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-100 break-words">{item.name}</p>
                    <div
                      role="presentation"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {linked.has(item.id) ? <p className="text-sm text-cyan-300">{formatRub(item.valueRub)} · {stamp(linked.get(item.id)!.observed_at)}</p> : <MoneyInput
                        value={item.valueRub || ""}
                        onValueChange={(n) => updateAssetValues({ [item.id]: n })}
                        className="mt-0.5 w-full max-w-[9rem] rounded-md border border-slate-700/80 bg-slate-950/80 px-2 py-0.5 font-mono text-sm text-cyan-400/90"
                        aria-label={`Стоимость ${item.name}`}
                      />}
                    </div>
                  </div>
                </button>
                <div className="flex w-[4.5rem] shrink-0 flex-col items-end">
                  <button
                    type="button"
                    data-no-drag-scroll
                    onClick={() => handleDeleteAsset(item)}
                    className="rounded-md p-1 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                    aria-label={`Удалить ${item.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  {!linked.has(item.id) && <span className="text-right text-[10px] text-slate-400">Ручная оценка</span>}
                  <AssetItemSideMetrics item={item} />
                </div>
              </div>
            );
          })}
          {category.items.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-600">Нет активов — нажмите +</p>
          )}
        </DragScrollArea>
      </article>
      <AddAssetModal open={addOpen} category={category} onClose={() => setAddOpen(false)} />
      <AssetDetailModal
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
