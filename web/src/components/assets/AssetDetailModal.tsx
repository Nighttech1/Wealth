import { useEffect, useMemo, useState } from "react";
import { usePortfolio } from "../../context/PortfolioContext";
import { useSettings } from "../../context/SettingsContext";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { GoalHistoryRow, GoalPeriodGranularity } from "../../data/mockFinancialGoals";
import type { AssetCategory, AssetItem } from "../../types/asset";
import type { PortfolioValueRow } from "../../types/assetPortfolio";
import type { GoalTimeRange } from "../../utils/goalChart";
import {
  ASSET_METRIC_LABELS,
  computeAssetMetricRows,
  metricDisplayValue,
  type AssetMetricId,
} from "../../utils/assetMetrics";
import { formatRub } from "../../utils/format";
import {
  applyWidgetValueToPortfolioRows,
  valueRubFromPortfolioRows,
} from "../../utils/portfolioSync";
import { enrichPortfolioValueRows } from "../../utils/planFactAutomation";
import { filterRowsByYear } from "../../utils/periodYear";
import { getYearsWithAssetData } from "../../utils/yearFinancialMetrics";
import { toggleYearInSet } from "../../utils/yearRowGroups";
import { YearStepper } from "../ui/YearStepper";
import { AssetSeriesChart } from "../charts/AssetSeriesChart";
import { PortfolioValueChart } from "../charts/PortfolioValueChart";
import { DragScrollArea } from "../ui/DragScrollArea";
import { PlanFactTable } from "./PlanFactTable";
import { PortfolioValueTable } from "./PortfolioValueTable";
import { MetricHintTooltip } from "./MetricHintTooltip";
import { loadAssetDetail, saveAssetDetail } from "../../utils/assetDetailStore";
import { markUserDataInitialized } from "../../services/appBackup";
import { normalizePortfolioRowsFromStorage } from "../../utils/portfolioGranularity";

import { manualAssetKinds } from "./allocationByAssetType";

interface AssetDetailModalProps {
  editableKind?: boolean;
  item: AssetItem | null;
  category: AssetCategory | null;
  onClose: () => void;
  /** Для фин. рынка — обновление своего портфеля, не активов */
  updateAssetValues?: (values: Record<string, number>) => void;
}

type TabId = "data" | "portfolio" | "profit" | "metrics";

const CHART_RANGES: { id: GoalTimeRange; label: string }[] = [
  { id: "3m", label: "3 мес." },
  { id: "6m", label: "6 мес." },
  { id: "12m", label: "12 мес." },
  { id: "all", label: "Всё" },
];

const METRIC_IDS = Object.keys(ASSET_METRIC_LABELS) as AssetMetricId[];

function ChartRangePicker({
  range,
  onChange,
}: {
  range: GoalTimeRange;
  onChange: (r: GoalTimeRange) => void;
}) {
  return (
    <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-1">
      {CHART_RANGES.map((r) => (
        <button
          key={r.id}
          type="button"
          onClick={() => onChange(r.id)}
          className={`rounded-md px-2 py-1 font-mono text-[10px] ${
            range === r.id ? "bg-cyan-500/20 text-cyan-300" : "text-slate-500"
          }`}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}

export function AssetDetailModal({
  item,
  editableKind = false,
  category,
  onClose,
  updateAssetValues: updateAssetValuesProp,
}: AssetDetailModalProps) {
  const { updateAssetValues: updateAssetsPortfolio, setAssetKind, portfolio, touchAssetDetails } = usePortfolio();
  const updateAssetValues = updateAssetValuesProp ?? updateAssetsPortfolio;
  const { showMetricHints, getYearFinancialParams } = useSettings();
  const [tab, setTab] = useState<TabId>("data");
  const [valueRows, setValueRows] = useState<PortfolioValueRow[]>([]);
  const [canonicalValueRows, setCanonicalValueRows] = useState<PortfolioValueRow[]>([]);
  const [profitRows, setProfitRows] = useState<GoalHistoryRow[]>([]);
  const [valueGran, setValueGran] = useState<GoalPeriodGranularity>("month");
  const [profitGran, setProfitGran] = useState<GoalPeriodGranularity>("month");
  const [metricId, setMetricId] = useState<AssetMetricId>("roi");
  const [metricYear, setMetricYear] = useState<number>(() => new Date().getFullYear());
  const [valueRange, setValueRange] = useState<GoalTimeRange>("all");
  const [profitRange, setProfitRange] = useState<GoalTimeRange>("all");
  const [expandedYears, setExpandedYears] = useState<Set<number>>(() => new Set());

  const toggleYear = (year: number) => {
    setExpandedYears((prev) => toggleYearInSet(prev, year));
  };

  useEffect(() => {
    if (!item) return;
    setTab("data");
    const stored = loadAssetDetail(item.id);
    const baseValues = stored?.valueRows?.length ? stored.valueRows : [];
    const baseProfit = stored?.profitRows?.length ? stored.profitRows : [];
    if (baseValues.length) {
      const widgetAdjusted = applyWidgetValueToPortfolioRows(baseValues, item.valueRub);
      const normalized = normalizePortfolioRowsFromStorage(
        widgetAdjusted,
        stored?.valueDisplayGranularity,
      );
      setCanonicalValueRows(normalized.canonicalMonthlyRows);
      setValueRows(normalized.displayRows);
      setValueGran(normalized.displayGranularity);
    } else {
      setCanonicalValueRows([]);
      setValueRows([]);
      setValueGran("month");
    }
    setProfitRows(baseProfit);
    setProfitGran("month");
    setMetricId("roi");
    setValueRange("all");
    setProfitRange("all");
  }, [item?.id]);

  useEffect(() => {
    if (!item?.id || (valueRows.length === 0 && canonicalValueRows.length === 0)) return;
    saveAssetDetail(item.id, {
      valueRows: canonicalValueRows.length > 0 ? canonicalValueRows : valueRows,
      profitRows,
      valueDisplayGranularity: valueGran,
    });
    markUserDataInitialized();
    touchAssetDetails();
  }, [item?.id, valueRows, canonicalValueRows, valueGran, profitRows, touchAssetDetails]);

  const metricYears = useMemo(
    () => getYearsWithAssetData(valueRows, profitRows),
    [valueRows, profitRows],
  );

  useEffect(() => {
    if (metricYears.length === 0) return;
    if (!metricYears.includes(metricYear)) {
      setMetricYear(metricYears[metricYears.length - 1]!);
    }
  }, [metricYears, metricYear]);

  const yearValueRows = useMemo(
    () => filterRowsByYear(valueRows, metricYear),
    [valueRows, metricYear],
  );
  const yearProfitRows = useMemo(
    () => filterRowsByYear(profitRows, metricYear),
    [profitRows, metricYear],
  );
  const yearParams = getYearFinancialParams(metricYear);

  useEffect(() => {
    if (!item) return;
    setCanonicalValueRows((prev) => applyWidgetValueToPortfolioRows(prev, item.valueRub));
    setValueRows((prev) => applyWidgetValueToPortfolioRows(prev, item.valueRub));
  }, [item?.id, item?.valueRub]);

  const metricRowsById = useMemo(() => {
    const enrichedValues = enrichPortfolioValueRows(yearValueRows);
    const enrichedProfit = yearProfitRows;
    const map = {} as Record<AssetMetricId, GoalHistoryRow[]>;
    for (const id of METRIC_IDS) {
      map[id] = computeAssetMetricRows(id, enrichedValues, enrichedProfit, yearParams);
    }
    return map;
  }, [yearValueRows, yearProfitRows, yearParams]);

  const activeMetricRows = metricRowsById[metricId] ?? [];

  const metricPlanFact = useMemo(() => {
    const last = activeMetricRows.at(-1);
    return { plan: last?.plan ?? 0, fact: last?.fact ?? 0 };
  }, [activeMetricRows]);

  const syncWidgetValue = (rows: PortfolioValueRow[]) => {
    if (!item) return;
    const valueRub = valueRubFromPortfolioRows(rows);
    if (valueRub !== null) {
      updateAssetValues({ [item.id]: valueRub });
    }
  };

  if (!item || !category) return null;

  const tabs: { id: TabId; label: string }[] = [
    { id: "data", label: "Ввод данных" },
    { id: "portfolio", label: "Стоимость в портфеле" },
    { id: "profit", label: "Генерация прибыли" },
    { id: "metrics", label: "Финансовые показатели" },
  ];

  const modal = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4" role="dialog" aria-modal>
      <button type="button" className="absolute inset-0 bg-black/75 backdrop-blur-md" onClick={onClose} />
      <div className="glass-card relative z-10 flex max-h-[92vh] w-full max-w-[min(96vw,72rem)] flex-col overflow-hidden shadow-glow">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3 sm:px-6">
          <div className="min-w-0 pr-4">
            <p className="text-xs text-slate-500">{category.title}</p>
            {editableKind && <label className="text-xs text-slate-400">Вид актива
              <select className="ml-2 rounded bg-slate-950 p-1" value={portfolio.categories.find(c => c.id === category.id)?.items.find(i => i.id === item.id)?.assetKind ?? ""}
                onChange={e => setAssetKind(category.id, item.id, e.target.value)}>
                <option value="">Определить по названию</option>{manualAssetKinds.map(name => <option key={name}>{name}</option>)}
              </select></label>}
            <h2 className="truncate text-xl font-bold text-white sm:text-2xl">{item.name}</h2>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-lg p-2 text-slate-500 hover:text-cyan-400">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav
          className="grid shrink-0 grid-cols-2 gap-1 border-b border-slate-800 bg-slate-950/90 px-3 py-2 sm:grid-cols-4 sm:px-4"
          aria-label="Разделы актива"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-2 py-2.5 text-center text-[11px] font-medium leading-tight sm:text-xs ${
                tab === t.id
                  ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                  : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <DragScrollArea axis="y" className="min-h-0 flex-1 p-4 sm:p-6">
          {tab === "data" && (
            <div className="space-y-8">
              <PortfolioValueTable
                title="Стоимость в портфеле"
                rows={valueRows}
                granularity={valueGran}
                canonicalMonthlyRows={canonicalValueRows}
                onRowsChange={(rows) => {
                  setValueRows(rows);
                  syncWidgetValue(rows);
                }}
                onCanonicalMonthlyRowsChange={setCanonicalValueRows}
                onGranularityChange={setValueGran}
                expandedYears={expandedYears}
                onToggleYear={toggleYear}
              />
              <PlanFactTable actualInput
                title="Генерация прибыли"
                rows={profitRows}
                granularity={profitGran}
                onRowsChange={setProfitRows}
                onGranularityChange={setProfitGran}
                lockPeriod
                expandedYears={expandedYears}
                onToggleYear={toggleYear}
              />
              <p className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-4 py-3 text-xs text-slate-500">
                Финансовые показатели рассчитываются автоматически: из стоимости в портфеле
                вычитаются прирост и пополнения, затем на основе скорректированной стоимости и прибыли
                считаются NPV, рентабельность, IRR, окупаемость, MOIC и CAGR. Смотрите вкладку
                «Финансовые показатели».
              </p>
            </div>
          )}

          {tab === "portfolio" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-2xl text-cyan-400">{formatRub(item.valueRub)}</p>
                <ChartRangePicker range={valueRange} onChange={setValueRange} />
              </div>
              <div className="mt-4">
                <PortfolioValueChart
                  rows={valueRows}
                  timeRange={valueRange}
                  height={300}
                  remountKey={`val-${valueRange}-${item.id}`}
                />
              </div>
            </>
          )}

          {tab === "profit" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-400">Прибыль актива</p>
                <ChartRangePicker range={profitRange} onChange={setProfitRange} />
              </div>
              <div className="mt-4">
                <AssetSeriesChart
                  rows={profitRows}
                  timeRange={profitRange}
                  height={300}
                  remountKey={`profit-${profitRange}-${item.id}`}
                  variant="line"
                  lineColor="#4ade80"
                />
              </div>
            </>
          )}

          {tab === "metrics" && (
            <div className="grid gap-6 lg:grid-cols-12">
              {metricYears.length === 0 ? (
                <p className="text-sm text-slate-500 lg:col-span-12">
                  Нет данных по годам — заполните таблицы «Стоимость в портфеле» и «Генерация прибыли».
                </p>
              ) : (
                <>
              <div className="lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center text-sm text-slate-400">
                    {ASSET_METRIC_LABELS[metricId]} · {metricYear} г.
                    <MetricHintTooltip metricId={metricId} enabled={showMetricHints} />
                  </p>
                  <YearStepper
                    year={metricYear}
                    onYearChange={setMetricYear}
                    minYear={metricYears[0]}
                    maxYear={metricYears[metricYears.length - 1]}
                  />
                </div>
                <div className="mt-4">
                  <AssetSeriesChart
                    rows={activeMetricRows}
                    timeRange="all"
                    height={280}
                    remountKey={`metric-${metricId}-${metricYear}`}
                    variant="line"
                    lineColor="#a78bfa"
                    seriesMode="period"
                    valueFormat={
                      metricId === "net" || metricId === "npv"
                        ? "money"
                        : metricId === "payback" || metricId === "moic"
                          ? "number"
                          : "percent"
                    }
                  />
                </div>
              </div>
              <div className="space-y-2 lg:col-span-5">
                <p className="text-sm text-slate-400">Показатели · план и факт · {metricYear} г.</p>
                {METRIC_IDS.map((id) => {
                  const rows = metricRowsById[id];
                  const last = rows?.at(-1);
                  const active = metricId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMetricId(id)}
                      className={`w-full rounded-xl border px-4 py-3 text-left ${
                        active
                          ? "border-cyan-500/50 bg-cyan-500/10"
                          : "border-slate-800 bg-white/5"
                      }`}
                    >
                      <p className="flex items-center text-sm text-slate-300">
                        {ASSET_METRIC_LABELS[id]}
                        <MetricHintTooltip metricId={id} enabled={showMetricHints} />
                      </p>
                      <div className="mt-2 flex justify-between font-mono text-sm">
                        <span className="text-amber-200/80">
                          План {last ? metricDisplayValue(id, last.plan) : "—"}
                        </span>
                        <span className="text-emerald-400">
                          Факт {last ? metricDisplayValue(id, last.fact) : "—"}
                        </span>
                      </div>
                    </button>
                  );
                })}
                <p className="text-xs text-slate-500">
                  Выбран: план {metricDisplayValue(metricId, metricPlanFact.plan)}, факт{" "}
                  {metricDisplayValue(metricId, metricPlanFact.fact)}
                </p>
              </div>
                </>
              )}
            </div>
          )}
        </DragScrollArea>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
