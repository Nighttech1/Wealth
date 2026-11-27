import { useEffect, useMemo, useState } from "react";
import { MonthlyTradePlan } from "./MonthlyTradePlan";
import { createPortal } from "react-dom";
import { ShoppingCart, Trash2, X } from "lucide-react";
import type { AssetCategory, AssetItem } from "../../types/asset";
import { iconForItem } from "../../data/categoryIcons";
import { useSettings } from "../../context/SettingsContext";
import { useValuation } from "../../context/ValuationContext";
import { getAssetQuickMetrics } from "../../utils/assetItemQuickMetrics";
import {
  applyWidgetValueToPortfolioRows,
} from "../../utils/portfolioSync";
import { loadAssetDetail, saveAssetDetail } from "../../utils/assetDetailStore";
import {
  computePlannedAssetMetrics,
  expectedValueFromGrowth,
  growthPercentFromExpectedValue,
  loadPurchasePlan,
  portfolioPlanTotalMetrics,
  purchasePlanMonthLabelGenitive,
  savePurchasePlan,
  type PlannedPurchaseAsset,
  type PurchasePlanStore,
} from "../../utils/purchasePlan";
import { DragScrollArea } from "../ui/DragScrollArea";
import { GreenFab } from "../ui/GreenFab";
import { MoneyInput } from "../ui/MoneyInput";
import { CategoryItemsDonut } from "./CategoryItemsDonut";
import {
  PlannedAssetDetailModal,
  clearPlannedAssetDetail,
} from "./PlannedAssetDetailModal";

/** Единый стиль полей ввода — как в бюджете и виджетах активов */
export const FORM_INPUT_CLASS =
  "w-full rounded-md border border-slate-600/70 bg-slate-900/70 px-2 py-1.5 text-sm text-slate-100 shadow-inner hover:border-cyan-500/40 focus:border-cyan-400 focus:bg-slate-950 focus:outline-none focus:ring-1 focus:ring-cyan-500/40";

export const FORM_MONEY_INPUT_CLASS = `${FORM_INPUT_CLASS} font-mono text-right text-cyan-400/90`;

interface PurchasePlanModalProps {
  open: boolean;
  onClose: () => void;
  categories: AssetCategory[];
}

function emptyAsset(): PlannedPurchaseAsset {
  return {
    id: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: "",
    costRub: 0,
    expectedValueRub: 0,
  };
}

function plannedAssetsToDonutItems(assets: PlannedPurchaseAsset[]): AssetItem[] {
  return assets
    .filter((a) => a.costRub > 0 || a.name.trim())
    .map((a) => ({
      id: a.id,
      name: a.name.trim() || "Без названия",
      valueRub: a.costRub,
      metric: "—",
      icon: iconForItem(a.id),
    }));
}

function PlannedAssetSideMetrics({
  asset,
  detailsRevision,
}: {
  asset: PlannedPurchaseAsset;
  detailsRevision: number;
}) {
  const { money } = useValuation();
  const { getYearFinancialParams } = useSettings();
  const year = new Date().getFullYear();
  const item: AssetItem = useMemo(
    () => ({
      id: asset.id,
      name: asset.name.trim() || "Актив",
      valueRub: asset.costRub,
      metric: "—",
      icon: iconForItem(asset.id),
    }),
    [asset.id, asset.name, asset.costRub],
  );
  const tableMetrics = useMemo(
    () => getAssetQuickMetrics(item, getYearFinancialParams(year), year, money),
    [item, getYearFinancialParams, year, detailsRevision, money],
  );
  const simpleMetrics = computePlannedAssetMetrics(asset);

  if (tableMetrics.hasRealData) {
    return (
      <div className="flex flex-col items-end gap-0.5 pt-0.5">
        <p className="whitespace-nowrap text-[9px] leading-tight text-emerald-400/90">
          NPV {tableMetrics.npvLabel}
        </p>
        <p className="whitespace-nowrap text-[9px] leading-tight text-violet-400/80">
          IRR {tableMetrics.irrLabel}
        </p>
      </div>
    );
  }

  if (asset.costRub <= 0 && asset.expectedValueRub <= 0) return null;

  return (
    <div className="flex flex-col items-end gap-0.5 pt-0.5">
      <p className="whitespace-nowrap text-[9px] leading-tight text-emerald-400/90">
        {money(simpleMetrics.profitRub)}
      </p>
      <p className="whitespace-nowrap text-[9px] leading-tight text-violet-400/80">
        {simpleMetrics.returnPercent !== null ? `${simpleMetrics.returnPercent}%` : "—"}
      </p>
    </div>
  );
}

function syncCostToDetailTables(asset: PlannedPurchaseAsset, onDetailsSaved?: () => void) {
  const stored = loadAssetDetail(asset.id);
  if (!stored?.valueRows?.length) return;
  const valueRows = applyWidgetValueToPortfolioRows(stored.valueRows, asset.costRub);
  saveAssetDetail(asset.id, { ...stored, valueRows });
  onDetailsSaved?.();
}

function PlannedPurchaseAssetRow({
  asset,
  categoryColor,
  detailsRevision,
  onChange,
  onRemove,
  onOpenDetail,
  onDetailsSaved,
}: {
  asset: PlannedPurchaseAsset;
  categoryColor: string;
  detailsRevision: number;
  onChange: (next: PlannedPurchaseAsset) => void;
  onRemove: () => void;
  onOpenDetail: () => void;
  onDetailsSaved?: () => void;
}) {
  const Icon = iconForItem(asset.id);
  const growth =
    growthPercentFromExpectedValue(asset.costRub, asset.expectedValueRub) ?? 0;

  const handleDelete = () => {
    const label = asset.name.trim() || "актив";
    if (!window.confirm(`Удалить «${label}» из плана закупки?`)) return;
    clearPlannedAssetDetail(asset.id);
    onRemove();
  };

  const patchAsset = (next: PlannedPurchaseAsset) => {
    onChange(next);
    if (next.costRub !== asset.costRub) {
      syncCostToDetailTables(next, onDetailsSaved);
    }
  };

  return (
    <div role="listitem" className="relative flex shrink-0 gap-1">
      <button
        type="button"
        onClick={onOpenDetail}
        className="flex min-w-0 flex-1 items-start gap-3 rounded-xl border border-slate-800/60 bg-slate-950/40 p-3 text-left transition hover:border-cyan-500/40 hover:bg-slate-900/60"
      >
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/80 text-cyan-400"
          style={{ boxShadow: `0 0 10px ${categoryColor}22` }}
        >
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <div
            role="presentation"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <input
              value={asset.name}
              onChange={(e) => patchAsset({ ...asset, name: e.target.value })}
              placeholder="Название актива"
              autoComplete="off"
              className={`${FORM_INPUT_CLASS} font-medium text-slate-100`}
            />
          </div>
          <div
            className="grid gap-2 sm:grid-cols-2"
            role="presentation"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <label className="block min-w-0">
              <span className="text-[10px] uppercase tracking-wide text-slate-500">
                Стоимость (RUB)
              </span>
              <MoneyInput
                value={asset.costRub || ""}
                onValueChange={(costRub) => patchAsset({ ...asset, costRub })}
                className={`mt-0.5 ${FORM_MONEY_INPUT_CLASS}`}
                aria-label={`Стоимость ${asset.name || "актива"}`}
              />
            </label>
            <label className="block min-w-0">
              <span className="text-[10px] uppercase tracking-wide text-slate-500">
                Через год (RUB)
              </span>
              <MoneyInput
                value={asset.expectedValueRub || ""}
                onValueChange={(expectedValueRub) =>
                  patchAsset({ ...asset, expectedValueRub })
                }
                className={`mt-0.5 ${FORM_MONEY_INPUT_CLASS}`}
                aria-label={`Ожидаемая стоимость ${asset.name || "актива"}`}
              />
            </label>
          </div>
          <div
            className="max-w-[8rem]"
            role="presentation"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <label className="block">
              <span className="text-[10px] uppercase tracking-wide text-slate-500">
                Рост %
              </span>
              <input
                type="number"
                step="0.1"
                value={growth || ""}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  if (!Number.isFinite(pct)) return;
                  patchAsset({
                    ...asset,
                    expectedValueRub: expectedValueFromGrowth(asset.costRub, pct),
                  });
                }}
                placeholder="%"
                autoComplete="off"
                className={`mt-0.5 ${FORM_INPUT_CLASS} text-right font-mono text-violet-300`}
              />
            </label>
          </div>
          <p className="text-[10px] text-cyan-500/80">
            Нажмите на карточку — таблицы «Стоимость в портфеле» и «Генерация прибыли»
          </p>
        </div>
      </button>
      <div className="flex w-[4.5rem] shrink-0 flex-col items-end">
        <button
          type="button"
          data-no-drag-scroll
          onClick={handleDelete}
          className="rounded-md p-1 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400"
          aria-label={`Удалить ${asset.name || "актив"}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
        <PlannedAssetSideMetrics asset={asset} detailsRevision={detailsRevision} />
      </div>
    </div>
  );
}

function PurchasePlanCategoryPanel({
  category,
  assets,
  onChangeAssets,
}: {
  category: AssetCategory;
  assets: PlannedPurchaseAsset[];
  onChangeAssets: (assets: PlannedPurchaseAsset[]) => void;
}) {
  const { money } = useValuation();
  const totals = useMemo(() => portfolioPlanTotalMetrics(assets), [assets]);
  const donutItems = useMemo(() => plannedAssetsToDonutItems(assets), [assets]);
  const donutTotal = donutItems.reduce((s, i) => s + i.valueRub, 0);
  const [detailAssetId, setDetailAssetId] = useState<string | null>(null);
  const [detailsRevision, setDetailsRevision] = useState(0);

  const detailAsset = assets.find((a) => a.id === detailAssetId) ?? null;
  const bumpDetailsRevision = () => setDetailsRevision((v) => v + 1);

  return (
    <>
    <article className="glass-card flex min-h-[280px] flex-col p-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-sm font-semibold uppercase tracking-wider text-slate-300">
            {category.title}
          </h3>
          <p className="mt-1 font-mono text-sm font-semibold text-cyan-400">
            {money(totals.totalCost)}
          </p>
        </div>
        <GreenFab size="sm" label="Добавить актив" onClick={() => onChangeAssets([...assets, emptyAsset()])} />
      </div>

      {donutItems.length > 0 && (
        <div className="mb-3 shrink-0 border-b border-slate-800/60 pb-3">
          <CategoryItemsDonut
            items={donutItems}
            totalRub={donutTotal || totals.totalCost}
            accentColor={category.color}
            size="small"
          />
        </div>
      )}

      <DragScrollArea axis="y" role="list" className="flex min-h-0 flex-1 flex-col gap-3 pr-1">
        {assets.map((asset) => (
          <PlannedPurchaseAssetRow
            key={asset.id}
            asset={asset}
            categoryColor={category.color}
            detailsRevision={detailsRevision}
            onChange={(next) =>
              onChangeAssets(assets.map((a) => (a.id === asset.id ? next : a)))
            }
            onRemove={() => onChangeAssets(assets.filter((a) => a.id !== asset.id))}
            onOpenDetail={() => setDetailAssetId(asset.id)}
            onDetailsSaved={bumpDetailsRevision}
          />
        ))}
        {assets.length === 0 && (
          <p className="py-6 text-center text-xs text-slate-600">
            Нет активов в плане — нажмите «+»
          </p>
        )}
      </DragScrollArea>

      {assets.length > 0 && (
        <div className="mt-3 shrink-0 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">Итого по категории</span>
            <span className="font-mono">
              {money(totals.totalCost)} → {money(totals.totalExpected)}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            Прогноз прибыли{" "}
            <span className="text-emerald-300">{money(totals.totalProfit)}</span>
            {totals.totalReturnPercent !== null && (
              <>
                {" "}
                · доходность{" "}
                <span className="text-cyan-300">{totals.totalReturnPercent}%</span>
              </>
            )}
          </p>
        </div>
      )}
    </article>
    <PlannedAssetDetailModal
      asset={detailAsset}
      category={category}
      onClose={() => setDetailAssetId(null)}
      onAssetChange={(next) => {
        onChangeAssets(assets.map((a) => (a.id === next.id ? next : a)));
        bumpDetailsRevision();
      }}
      onDetailsSaved={bumpDetailsRevision}
    />
    </>
  );
}

export function PurchasePlanModal({ open, onClose, categories }: PurchasePlanModalProps) {
  const { money } = useValuation();
  const [section,setSection]=useState<"trades"|"valuation">("trades");
  const [plan, setPlan] = useState<PurchasePlanStore>(() => loadPurchasePlan());
  const [activePortfolioId, setActivePortfolioId] = useState<string>(
    () => categories[0]?.id ?? "",
  );

  useEffect(() => {
    if (!open) return;
    const loaded = loadPurchasePlan();
    setPlan(loaded);
    setActivePortfolioId((prev) => {
      if (prev && categories.some((c) => c.id === prev)) return prev;
      return categories[0]?.id ?? "";
    });
  }, [open, categories]);

  const activeCategory = categories.find((c) => c.id === activePortfolioId);

  const allTotals = useMemo(() => {
    const allAssets = Object.values(plan.portfolios).flat();
    return portfolioPlanTotalMetrics(allAssets);
  }, [plan.portfolios]);

  const persist = (next: PurchasePlanStore) => {
    setPlan(next);
    savePurchasePlan(next);
  };

  const updateAssets = (portfolioId: string, assets: PlannedPurchaseAsset[]) => {
    persist({
      ...plan,
      portfolios: { ...plan.portfolios, [portfolioId]: assets },
    });
  };

  if (!open) return null;



  const modal = (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4" role="dialog" aria-modal>
      <button type="button" className="absolute inset-0 bg-black/75 backdrop-blur-md" onClick={onClose} />
      <div className="glass-card relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden shadow-glow">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 p-5 md:p-6">
          <div>
            <h2 className="text-xl font-semibold">Финансовый план</h2>
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              {(["trades","valuation"] as const).map(key=><button key={key} aria-pressed={section===key}
                className={section===key?"text-cyan-300 underline underline-offset-4":"text-slate-400"}
                onClick={()=>setSection(key)}>{key==="trades"?"Покупки и продажи":"Расчёт стоимости через год"}</button>)}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть финансовый план" className="text-slate-500 hover:text-cyan-400">
            <X className="h-5 w-5" />
          </button>
        </div>

        {section==="valuation" && <p className="px-5 pt-3 text-sm text-slate-400">Сценарий для сравнения цены покупки и ожидаемой стоимости через год. В список покупок и продаж расчёт не записывается.</p>}
        {section==="trades" ? <MonthlyTradePlan/> : categories.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Сначала добавьте категории активов в разделе «Активы».
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 border-b border-slate-800 px-5 py-3 md:px-6">
              {categories.map((cat) => {
                const count = (plan.portfolios[cat.id] ?? []).length;
                const active = cat.id === activePortfolioId;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActivePortfolioId(cat.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300"
                        : "border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <span
                      className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle"
                      style={{ backgroundColor: cat.color }}
                    />
                    {cat.title}
                    {count > 0 ? ` (${count})` : ""}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-auto p-5 md:p-6">
              {activeCategory && (
                <PurchasePlanCategoryPanel
                  category={activeCategory}
                  assets={plan.portfolios[activePortfolioId] ?? []}
                  onChangeAssets={(assets) => updateAssets(activePortfolioId, assets)}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-5 py-4 md:px-6">
              <p className="text-xs text-slate-500">
                Итого по всем категориям: закупка {money(allTotals.totalCost)} → через год{" "}
                {money(allTotals.totalExpected)} · прогноз прибыли{" "}
                <span className="text-emerald-300">{money(allTotals.totalProfit)}</span>
                {allTotals.totalReturnPercent !== null && (
                  <> · доходность <span className="text-cyan-300">{allTotals.totalReturnPercent}%</span></>
                )}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-cyan-500/20 px-4 py-2 text-sm font-medium text-cyan-300 ring-1 ring-cyan-500/40 hover:bg-cyan-500/30"
              >
                Готово
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}

export function PurchasePlanWidget({ onOpen }: { categories: AssetCategory[]; onOpen: () => void }) {
  const month = purchasePlanMonthLabelGenitive();
  return (
    <button
      type="button"
      onClick={onOpen}
      className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-left transition hover:border-amber-500/50 hover:bg-amber-500/15"
    >
      <div className="flex items-center gap-2">
        <ShoppingCart className="h-4 w-4 text-amber-400" aria-hidden />
        <p className="text-xs text-slate-500">Финансовый план</p>
      </div>
      <p className="mt-1 font-mono text-lg font-semibold capitalize text-amber-200">
        {month}
      </p>
    </button>
  );
}
