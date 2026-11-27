import { useValuation } from "../../context/ValuationContext";
import { useDirectorValues } from "../../services/directorValues";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePortfolio } from "../../context/PortfolioContext";
import { useSettings } from "../../context/SettingsContext";
import { askDynamicsAi } from "../../services/aiAssistant";
import {
  aggregateDynamicsExtras,
  buildAssetDynamicsTable,
  buildCategoryDonutSlices,
  buildDynamicsExtrasGrid,
  DYNAMICS_SCALE_OPTIONS,
  isDynamicsRowVisible,
  type BuiltDynamicsRow,
  type DynamicsScale,
} from "../../utils/assetDynamics";
import {
  loadSnapshots,
  mergeSnapshotStore,
  saveSnapshotStore,
  type SnapshotStore,
} from "../../utils/assetDynamicsSnapshots";
import { calendarMonthId, isCurrentCalendarMonth } from "../../utils/calendarMonths";
import { portfolioItemValuesSignature } from "../../utils/portfolioSync";
import { DragScrollArea } from "../ui/DragScrollArea";
import { YearStepper } from "../ui/YearStepper";
import { AiChatPanel } from "../ui/AiChatPanel";
import { AssetDynamicsDonut } from "./AssetDynamicsDonut";

function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("ru-RU",{maximumFractionDigits:1});
}

function rowClass(row: BuiltDynamicsRow): string {
  if (row.kind === "total") return "bg-amber-500/10 font-semibold text-amber-200/95";
  if (row.kind === "invest_income") return "bg-cyan-500/5 text-cyan-300/90 italic";
  if (row.kind === "category") return "bg-slate-900/60 font-semibold text-slate-100";
  return "text-slate-300 hover:bg-white/5";
}

import { useAssetList } from "./AssetListTools";
import { brokerMetrics, brokerPeriodValue, observedMonth, type BrokerMetrics } from "./portfolioPerformance";
import type { BookPortfolio } from "./portfolioBook";

interface AssetDynamicsTableProps {
  portfolioTree?:boolean;
  showAssistant?:boolean;
  categories?: BookPortfolio[];
  onSnapshotsApplied?: (patch: import("../../utils/assetDynamicsSnapshots").SnapshotStore) => void;
  portfolioRevision?: number;
  /** Отдельное хранилище снимков (например, финансовый рынок) */
  snapshotStorageKey?: string;
}

export function AssetDynamicsTable({
  categories: categoriesProp,
  portfolioTree=false,
  showAssistant=true,
  onSnapshotsApplied,
  portfolioRevision = 0,
  snapshotStorageKey,
}: AssetDynamicsTableProps) {
  const { portfolio, portfolioRevision: assetsRevision } = usePortfolio();
  const fx=useValuation();
  const director = useDirectorValues();
  const list=useAssetList();
  const revision = portfolioRevision || assetsRevision;
  const { aiApiKey, aiApiBaseUrl, aiUpstreamUrl, aiModel, aiTablePrompt } = useSettings();
  const categories: BookPortfolio[] = categoriesProp ?? portfolio.categories;
  const today = new Date().toDateString();
  const now = useMemo(() => new Date(today), [today]);
  const currentMonthId = calendarMonthId(now.getFullYear(), now.getMonth());
  const sectionRef = useRef<HTMLElement>(null);

  const [selectedYear, setSelectedYear] = useState(() => now.getFullYear());
  const minYear = 2025;
  const [maxSelectableYear, setMaxSelectableYear] = useState(() =>
    Math.max(now.getFullYear(), 2026) + 1,
  );

  const handleYearChange = (year: number) => {
    setSelectedYear(year);
    if (year >= maxSelectableYear) {
      setMaxSelectableYear(year + 1);
    }
  };
  const [scale, setScale] = useState<DynamicsScale>("month");
  const [selectedColumnId, setSelectedColumnId] = useState<string | null>(
    () => currentMonthId,
  );
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    () => new Set(portfolioTree ? [] : categories.map((c) => c.id)),
  );
  const [showProfitColumn, setShowProfitColumn] = useState(true);
  const [showProfitabilityColumn, setShowProfitabilityColumn] = useState(true);
  const [snapshotRevision, setSnapshotRevision] = useState(0);
  const [canUndo, setCanUndo] = useState(false);
  const undoSnapshot = useRef<SnapshotStore | null>(null);

  const valuesSignature = portfolioItemValuesSignature(categories);

  const { columns, rows } = useMemo(
    () => {
      const table=buildAssetDynamicsTable(categories,scale,selectedYear,now,snapshotStorageKey);
      if (portfolioTree) for (const p of categories) {
        if (!p.source) continue;
        const holdings=new Map(p.items.map(i=>[i.id,i]));
        for (const row of table.rows.filter(r=>r.categoryId===p.id)) {
          for (const col of table.columns) row.months[col.id]=brokerPeriodValue(p.source,col,holdings.get(row.id));
        }
      }
      return table;
    },
    [categories, scale, selectedYear, now, snapshotRevision, valuesSignature, revision, snapshotStorageKey, portfolioTree],
  );

  useEffect(() => {
    if (portfolioTree) return;
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      for (const cat of categories) {
        if (!next.has(cat.id)) next.add(cat.id);
      }
      return next;
    });
  }, [categories, portfolioTree]);

  useEffect(() => {
    if (columns.length === 0) return;
    const preferredId =
      selectedYear === now.getFullYear() && columns.some((c) => c.id === currentMonthId)
        ? currentMonthId
        : columns[columns.length - 1]!.id;
    setSelectedColumnId((prev) => {
      return prev && columns.some((c) => c.id === prev) ? prev : preferredId;
    });
  }, [columns, currentMonthId, selectedYear, now]);

  useEffect(() => {
    if (!selectedColumnId || !sectionRef.current) return;
    const scrollEl = sectionRef.current.querySelector<HTMLElement>(".drag-scroll-area");
    if (!scrollEl) return;
    const el = scrollEl.querySelector<HTMLElement>(
      `[data-column-id="${selectedColumnId}"]`,
    );
    if (el) {
      const offset = el.getBoundingClientRect().left - scrollEl.getBoundingClientRect().left;
      scrollEl.scrollLeft += offset + el.offsetWidth / 2 - scrollEl.clientWidth / 2;
    }
  }, [selectedColumnId, columns, selectedYear, scale]);

  const toggleCategory = (categoryId: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  };

  const selectedCol = columns.find((c) => c.id === selectedColumnId) ?? columns[0];
  const value = (row:BuiltDynamicsRow) => selectedCol ? row.months[selectedCol.id] ?? 0 : 0;
  function portfolioRows(): BuiltDynamicsRow[] {
    const shown: BuiltDynamicsRow[] = [];
    for (const p of categories) {
      const root = rows.find(r=>r.kind==="category" && r.categoryId===p.id);
      if (!root) continue;
      const types = new Map<string,BuiltDynamicsRow[]>();
      const kinds = new Map(p.items.map(i=>[i.id,i.assetKind ?? "Вид не определён"]));
      for (const r of rows.filter(r=>r.kind==="asset" && r.categoryId===p.id)) {
        const key = kinds.get(r.id)!;
        if (!types.has(key)) types.set(key,[]);
        types.get(key)!.push(r);
      }
      const reported = p.allocationTotals;
      for (const kind of reported?.keys() ?? []) {
        if (!types.has(kind)) types.set(kind, []);
      }
      const children: BuiltDynamicsRow[] = [];
      for (const [label, positions] of types) {
        const id = JSON.stringify([p.id,label]);
        const months: BuiltDynamicsRow["months"] = {};
        for (const c of columns) {
          const values = positions.map(r=>r.months[c.id]).filter((n):n is number=>typeof n==="number");
          const amount = reported?.get(label);
          months[c.id] = amount != null && c.calendarMonths.some(cm=>p.source ? cm.id===observedMonth(p.source.observed_at) : isCurrentCalendarMonth(cm,now))
            ? amount / 100 : values.length ? values.reduce((a,b)=>a+b,0) : null;
        }
        const group = {...root,id,categoryId:id,parentCategoryId:p.id,label,months};
        const matches=list.rows(positions,r=>r.label,value);
        if (list.rows([group],r=>r.label,value).length || matches.length) {
          children.push(group);
          if (expandedCategories.has(id)) children.push(...matches);
        }
      }
      if (list.rows([root],r=>r.label,value).length || children.length) {
        shown.push(root);
        if (expandedCategories.has(p.id)) shown.push(...children);
      }
    }
    return shown;
  }
  const donutSlices = useMemo(
    () =>
      selectedCol
        ? buildCategoryDonutSlices(categories, selectedCol.id, rows)
        : [],
    [categories, selectedCol, rows],
  );

  const extrasGrid = useMemo(() => {
    const grid:Map<string,Map<string,BrokerMetrics>> = buildDynamicsExtrasGrid(categories,columns,rows);
    if (!portfolioTree) return grid;
    for (const p of categories) {
      const groups = new Map<string,typeof p.items>();
      for (const i of p.items) {
        const k=i.assetKind ?? "Вид не определён";
        groups.set(k,[...(groups.get(k)??[]),i]);
      }
      for (const k of p.allocationTotals?.keys()??[]) if (!groups.has(k)) groups.set(k,[]);
      for (const [kind,items] of groups) {
        grid.set(JSON.stringify([p.id,kind]),new Map(columns.map(col=>[col.id,p.source
          ? brokerMetrics(p.source,items,col) : aggregateDynamicsExtras(items,col)])));
      }
      const source=p.source;
      if (!source) continue;
      grid.set("cat-"+p.id,new Map(columns.map(col=>[col.id,brokerMetrics(source,p.items,col,true)])));
      for (const i of p.items) grid.set(i.id,new Map(columns.map(col=>[col.id,brokerMetrics(source,[i],col)])));
    }
    return grid;
  }, [categories, columns, rows, director, portfolioTree]);

  const colsPerMonth =
    1 + (showProfitColumn ? 1 : 0) + (showProfitabilityColumn ? 1 : 0);
  const showSubHeaders = showProfitColumn || showProfitabilityColumn;

  const loadStore = useCallback(
    () => loadSnapshots(snapshotStorageKey),
    [snapshotStorageKey],
  );

  const applySnapshots = useCallback(
    (patch: SnapshotStore) => {
      const merged = mergeSnapshotStore(loadStore(), patch);
      saveSnapshotStore(merged, snapshotStorageKey);
      setSnapshotRevision((v) => v + 1);
      onSnapshotsApplied?.(patch);
    },
    [onSnapshotsApplied, loadStore, snapshotStorageKey],
  );

  const handleAiSend = useCallback(
    async (
      messages: Parameters<typeof askDynamicsAi>[0]["messages"],
      fileTexts: string[],
    ) => {
      undoSnapshot.current = loadStore();
      setCanUndo(true);
      const result = await askDynamicsAi({
        apiKey: aiApiKey,
        apiBaseUrl: aiApiBaseUrl,
        model: aiModel,
        categories,
        calendarMonths: columns.flatMap((c) => c.calendarMonths.map((cm) => cm.id)),
        snapshots: loadStore(),
        messages,
        fileTexts,
        tablePromptBase: aiTablePrompt,
        upstreamUrl: aiUpstreamUrl,
      });
      if (result.update?.snapshots) {
        applySnapshots(result.update.snapshots);
      } else {
        undoSnapshot.current = null;
        setCanUndo(false);
      }
      return result.reply;
    },
    [
      aiApiKey,
      aiApiBaseUrl,
      aiUpstreamUrl,
      aiModel,
      aiTablePrompt,
      applySnapshots,
      categories,
      columns,
      loadStore,
    ],
  );

  return (
    <section ref={sectionRef} className="glass-card min-w-0 p-4 md:p-7" aria-label="Динамика активов">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">
            Динамика активов
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Последняя оценка за период в {fx.currency}{showProfitabilityColumn && " · ROI в процентах"}
          </p>
        </div>
        <div role="group" aria-label="Поиск и фильтры динамики" className="min-w-0 sm:ml-auto">
          {list.fields}
        </div>
      </div>
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowProfitColumn((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              showProfitColumn
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-slate-800 bg-slate-950/60 text-slate-500 hover:text-slate-300"
            }`}
          >
            {showProfitColumn ? "Скрыть генерацию прибыли" : "Показать генерацию прибыли"}
          </button>
          <button
            type="button"
            onClick={() => setShowProfitabilityColumn((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              showProfitabilityColumn
                ? "border-violet-500/40 bg-violet-500/15 text-violet-300"
                : "border-slate-800 bg-slate-950/60 text-slate-500 hover:text-slate-300"
            }`}
          >
            {showProfitabilityColumn ? "Скрыть рентабельность" : "Показать рентабельность"}
          </button>
          <YearStepper
            year={selectedYear}
            onYearChange={handleYearChange}
            minYear={minYear}
            maxYear={maxSelectableYear}
          />
          <div
            className="flex flex-wrap gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-1"
            role="group"
            aria-label="Масштаб"
          >
            {DYNAMICS_SCALE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScale(opt.id)}
                className={`rounded-md px-2.5 py-1.5 font-mono text-xs transition ${
                  scale === opt.id
                    ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                    : "text-slate-500 hover:text-slate-300"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_18rem] xl:items-start">
        <DragScrollArea
          axis="both"
          className="max-h-[min(70vh,640px)] rounded-xl border border-slate-800/80"
        >
          <table aria-label="Динамика по периодам" className="w-full min-w-[720px] border-separate border-spacing-0 text-sm tabular-nums">
            <thead className="sticky top-0 z-30 bg-slate-950">
              <tr className="border-b border-slate-800 bg-slate-950/80">
                <th
                  rowSpan={showSubHeaders ? 2 : 1}
                  className="sticky left-0 z-20 min-w-[128px] sm:min-w-[180px] bg-slate-950/95 px-4 py-3 text-left font-medium text-slate-400 backdrop-blur-md"
                >
                  Категория / актив
                </th>
                {columns.map((col) => {
                  const selected = col.id === selectedColumnId;
                  const isCurrent =
                    scale === "month" &&
                    col.calendarMonths.some((cm) => isCurrentCalendarMonth(cm, now));
                  return (
                    <th
                      key={col.id}
                      colSpan={colsPerMonth}
                      className="min-w-[88px] p-0"
                    >
                      <button
                        type="button"
                        data-column-id={col.id}
                        aria-pressed={selected}
                        onClick={() => setSelectedColumnId(col.id)}
                        className={`w-full px-3 py-3 text-center font-mono text-xs font-medium transition ${
                          selected
                            ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-inset ring-cyan-500/40"
                            : isCurrent
                              ? "text-cyan-400/80 hover:bg-cyan-500/10"
                              : "text-slate-500 hover:bg-white/5 hover:text-slate-300"
                        }`}
                      >
                        {col.label}
                      </button>
                    </th>
                  );
                })}
                <th
                  rowSpan={showSubHeaders ? 2 : 1}
                  className="min-w-[100px] px-4 py-3 text-left text-xs font-medium text-slate-500"
                >
                  Примечание
                </th>
              </tr>
              {showSubHeaders && (
                <tr className="border-b border-slate-800 bg-slate-950/60">
                  {columns.map((col) => (
                    <th key={`sub-${col.id}`} colSpan={colsPerMonth} className="p-0">
                      <div className="flex">
                        <span className="min-w-[72px] flex-1 px-2 py-1.5 text-center text-xs font-medium text-slate-500">
                          Стоимость
                        </span>
                        {showProfitColumn && (
                          <span className="min-w-[72px] flex-1 px-2 py-1.5 text-center text-xs font-medium text-emerald-500/80">
                            Прибыль
                          </span>
                        )}
                        {showProfitabilityColumn && (
                          <span className="min-w-[64px] flex-1 px-2 py-1.5 text-center text-xs font-medium text-violet-400/80">
                            ROI
                          </span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              )}
            </thead>
            <tbody>
              {(portfolioTree ? portfolioRows() : list.rows(rows.filter((_,i)=>isDynamicsRowVisible(rows,i,expandedCategories)),r=>r.label,r=>selectedCol?r.months[selectedCol.id]??0:0)).map((row) => {

                const isCategory = row.kind === "category";
                const isAsset = row.kind === "asset";
                const catId = row.categoryId;
                const expanded = catId ? expandedCategories.has(catId) : false;
                const rowExtras = extrasGrid.get(row.id);

                return (
                  <tr
                    key={row.id}
                    className={`border-b border-slate-800/50 transition ${rowClass(row)}`}
                  >
                    <td
                      className={`sticky left-0 z-10 max-w-[12rem] break-words py-2.5 text-left backdrop-blur-md ${
                        row.kind === "total"
                          ? "bg-amber-500/15 px-4 font-semibold text-amber-100"
                          : isCategory
                            ? "bg-slate-900/95 px-2"
                            : "bg-slate-950/95 px-4 pl-10"
                      }`}
                    >
                      <div className={portfolioTree && row.parentCategoryId ? "flex items-center gap-1.5 pl-4" : "flex items-center gap-1.5"}>
                        {isCategory && catId ? (
                          <button
                            type="button"
                            onClick={() => toggleCategory(catId)}
                            className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-cyan-400"
                            aria-expanded={expanded}
                            aria-label={expanded ? "Свернуть категорию" : "Развернуть категорию"}
                          >
                            <span aria-hidden className="wealth-chevron" />
                          </button>
                        ) : isAsset ? (
                          <span className="inline-block w-5 shrink-0" aria-hidden />
                        ) : null}
                        {isCategory && row.categoryColor && (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.categoryColor }}
                            aria-hidden
                          />
                        )}
                        <span className={isAsset ? "text-slate-400" : ""}>{row.label}</span>
                      </div>
                    </td>
                    {columns.map((col) => {
                      const highlighted = col.id === selectedColumnId;
                      const cellExtras = rowExtras?.get(col.id);
                      return (
                        <td key={col.id} colSpan={colsPerMonth} className="p-0">
                          <div className="flex">
                            <span
                              className={`min-w-[72px] flex-1 whitespace-nowrap px-2 py-2.5 text-right font-mono text-xs ${
                                highlighted ? "bg-cyan-500/10 text-cyan-100" : "text-slate-300"
                              } ${isCategory ? "font-semibold text-slate-200" : ""}`}
                            >
                              {fx.plain(row.months[col.id])}
                            </span>
                            {showProfitColumn && (
                              <span className="min-w-[72px] flex-1 whitespace-nowrap px-2 py-2.5 text-right font-mono text-xs text-emerald-300/90">
                                {cellExtras?.payoutAmounts ? fx.plain(fx.total(cellExtras.payoutAmounts),fx.currency) : fx.plain(cellExtras?.profit)}
                              </span>
                            )}
                            {showProfitabilityColumn && (
                              <span className="min-w-[64px] flex-1 whitespace-nowrap px-2 py-2.5 text-right font-mono text-xs text-violet-300/90">
                                {formatPercent(cellExtras?.profitability)}
                                {cellExtras?.roiBasis && <small className="block text-[9px] text-slate-400">{cellExtras.roiBasis}</small>}
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td className="px-4 py-2.5 text-left text-xs text-slate-500">
                      {row.note ?? ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DragScrollArea>

        {selectedCol && (
          <AssetDynamicsDonut
            slices={donutSlices}
            columnLabel={selectedCol.label}
          />
        )}
      </div>

      <div className="mt-6">
        {showAssistant && <AiChatPanel
          title="ИИ-помощник динамики"
          placeholder="Например: заполни случайным образом все ячейки за май от 1000 до 5000"
          onSend={handleAiSend}
          onUndo={() => {
            if (undoSnapshot.current) {
              saveSnapshotStore(undoSnapshot.current, snapshotStorageKey);
              setSnapshotRevision((v) => v + 1);
              undoSnapshot.current = null;
              setCanUndo(false);
            }
          }}
          canUndo={canUndo}
        />}
      </div>
    </section>
  );
}
