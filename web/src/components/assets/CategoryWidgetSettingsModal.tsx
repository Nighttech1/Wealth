import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { AssetCategory } from "../../types/asset";
import type { DonutSize, WidgetLayoutConfig } from "../../types/widgetLayout";
import { GRID_COLUMNS, GRID_ROW_HEIGHT_PX } from "../../types/widgetLayout";
import { clampGridUnit } from "../../utils/widgetLayout";
import { CategoryColorPicker } from "../ui/CategoryColorPicker";

interface CategoryWidgetSettingsModalProps {
  open: boolean;
  onClose: () => void;
  widgetId: string;
  category?: AssetCategory;
  layout: WidgetLayoutConfig;
  onSaveLayout: (layout: WidgetLayoutConfig) => void;
  onSaveCategory?: (patch: Partial<Pick<AssetCategory, "title" | "color">>) => void;
  title: string;
  showDonutSize?: boolean;
}

const DONUT_OPTIONS: { id: DonutSize; label: string; hint: string }[] = [
  { id: "small", label: "Маленький", hint: "как сейчас в карточке категории" },
  { id: "medium", label: "Средний", hint: "как донат «Распределение активов»" },
  { id: "large", label: "Большой", hint: "в 1,5 раза больше среднего" },
];

export function CategoryWidgetSettingsModal({
  open,
  onClose,
  widgetId,
  category,
  layout,
  onSaveLayout,
  onSaveCategory,
  title,
  showDonutSize = false,
}: CategoryWidgetSettingsModalProps) {
  const [gridCols, setGridCols] = useState(layout.gridCols);
  const [gridRows, setGridRows] = useState(layout.gridRows);
  const [donutSize, setDonutSize] = useState<DonutSize>(layout.donutSize ?? "small");
  const [color, setColor] = useState(category?.color ?? "#22d3ee");
  const [categoryTitle, setCategoryTitle] = useState(category?.title ?? "");

  useEffect(() => {
    if (!open) return;
    setGridCols(layout.gridCols);
    setGridRows(layout.gridRows);
    setDonutSize(layout.donutSize ?? "small");
    setColor(category?.color ?? "#22d3ee");
    setCategoryTitle(category?.title ?? "");
  }, [open, layout, category?.color, category?.title]);

  if (!open) return null;

  const previewWidth = (gridCols / GRID_COLUMNS) * 100;
  const previewHeight = gridRows * GRID_ROW_HEIGHT_PX;

  const save = () => {
    const nextLayout: WidgetLayoutConfig = {
      gridCols: clampGridUnit(gridCols),
      gridRows: clampGridUnit(gridRows),
      donutSize: showDonutSize ? donutSize : layout.donutSize,
    };
    onSaveLayout(nextLayout);
    if (category && onSaveCategory) {
      const patch: Partial<Pick<AssetCategory, "title" | "color">> = {};
      const nextTitle = categoryTitle.trim();
      if (nextTitle && nextTitle !== category.title) patch.title = nextTitle;
      if (color !== category.color) patch.color = color;
      if (Object.keys(patch).length > 0) onSaveCategory(patch);
    }
    onClose();
  };

  const modal = (
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal
      aria-labelledby="widget-settings-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Закрыть"
      />
      <div
        className="glass-card relative z-10 flex w-full max-w-lg max-h-[min(92dvh,calc(100dvh-2rem))] flex-col shadow-glow"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-800/80 px-6 py-5">
          <div>
            <h2 id="widget-settings-title" className="text-lg font-semibold text-white">
              Настройки виджета
            </h2>
            <p className="mt-1 text-sm text-slate-500">{title}</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-cyan-400">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Размер на сетке
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Сетка {GRID_COLUMNS} колонок · базовая высота строки {GRID_ROW_HEIGHT_PX}px
            </p>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs text-slate-500">Ширина (колонки)</span>
                <input
                  type="number"
                  min={1}
                  max={GRID_COLUMNS}
                  value={gridCols}
                  onChange={(e) => setGridCols(clampGridUnit(Number(e.target.value)))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
                />
              </label>
              <label className="block">
                <span className="text-xs text-slate-500">Высота (строки)</span>
                <input
                  type="number"
                  min={1}
                  max={GRID_COLUMNS}
                  value={gridRows}
                  onChange={(e) => setGridRows(clampGridUnit(Number(e.target.value)))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
                />
              </label>
            </div>
            <p className="mt-2 font-mono text-xs text-cyan-400/80">
              {clampGridUnit(gridCols)} × {clampGridUnit(gridRows)} · ~{Math.round(previewWidth)}%
              ширины
            </p>
            <div
              className="mt-3 rounded-lg border border-dashed border-cyan-500/40 bg-cyan-500/5"
              style={{ width: `${previewWidth}%`, height: `${Math.min(previewHeight, 120)}px` }}
              aria-hidden
            />
          </div>

          {showDonutSize && (
            <div className="mt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Размер доната
              </p>
              <div className="mt-2 space-y-2">
                {DONUT_OPTIONS.map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2 transition ${
                      donutSize === opt.id
                        ? "border-cyan-500/50 bg-cyan-500/10"
                        : "border-slate-800/80 bg-white/5 hover:border-slate-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`donut-${widgetId}`}
                      checked={donutSize === opt.id}
                      onChange={() => setDonutSize(opt.id)}
                      className="mt-1 accent-cyan-400"
                    />
                    <span>
                      <span className="text-sm text-slate-200">{opt.label}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">{opt.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {category && onSaveCategory && (
            <div className="mt-5 space-y-5 border-t border-slate-800/80 pt-5">
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Название категории
                </span>
                <input
                  type="text"
                  value={categoryTitle}
                  onChange={(e) => setCategoryTitle(e.target.value)}
                  maxLength={80}
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  placeholder="Например: Акции"
                />
              </label>
              <CategoryColorPicker value={color} onChange={setColor} />
            </div>
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-slate-800/80 bg-slate-950/60 px-6 py-4">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-slate-400">
            Отмена
          </button>
          <button
            type="button"
            onClick={save}
            className="rounded-lg bg-emerald-500/20 px-4 py-2 text-sm text-emerald-300 hover:bg-emerald-500/30"
          >
            Сохранить
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
