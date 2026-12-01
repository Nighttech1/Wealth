import { useValuation } from "../../context/ValuationContext";
import { useDirectorValues } from "../../services/directorValues";
import {
  Fragment,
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
  combineReturns,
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
import { useTableColumns } from "../ui/useTableColumns";
import { DragScrollArea } from "../ui/DragScrollArea";
import { YearStepper } from "../ui/YearStepper";
import { AiChatPanel } from "../ui/AiChatPanel";
import { AssetDynamicsDonut } from "./AssetDynamicsDonut";

const percent = new Intl.NumberFormat("ru-RU", { style:"percent", maximumFractionDigits:2 });
const rub = new Intl.NumberFormat("ru-RU", { style:"currency", currency:"RUB", maximumFractionDigits:2 });
const subcolumns = [["value","Стоимость"],["profit","Выплаты"],["roi","Результат"]] as const;

function formatPercent(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value !== 0 && Math.abs(value) < 0.01) return value < 0 ? "−0,01 % < ROI < 0 %" : "0 % < ROI < 0,01 %";
  return percent.format(value / 100);
}

function ReturnCell({metric}: {metric?: BrokerMetrics}) {
  if (metric?.gain == null || metric.invested == null || metric.profitability == null) return <>—</>;
  return <details data-no-drag-scroll className="wealth-roi">
    <summary title="Показать расчёт ROI">{formatPercent(metric.profitability)}</summary>
    <small>Результат {rub.format(metric.gain)} / база {rub.format(metric.invested)} × 100%.
      {metric.roiBasis && <> {metric.roiBasis}.</>}</small>
  </details>;
}

function rowClass(row: BuiltDynamicsRow): string {
  if (row.kind === "total") return "bg-[#282319] font-semibold text-amber-200";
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
  const scrollContext = useRef("");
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
      if (portfolioTree) {
        const total = table.rows.find(row => row.kind === "total");
        if (total) for (const col of table.columns) {
          const amounts = table.rows.filter(row => row.kind === "category").map(row => row.months[col.id]);
          const known = amounts.filter((v): v is number => v != null);
          total.months[col.id] = known.length ? known.reduce((a,b) => a+b,0) : null;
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
    const context = selectedYear + "/" + scale;
    if (!scrollEl || scrollContext.current === context) return;
    const el = scrollEl.querySelector<HTMLElement>(
      `[data-column-id="${selectedColumnId}"]`,
    );
    if (el) {
      scrollContext.current = context;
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
    const total = rows.find(row => row.kind === "total");
    if (total && !list.filtered) shown.push(total);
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
    const year = {id:"annual-roi", label:"ROI за год", calendarMonths:columns.flatMap(c => c.calendarMonths)};
    const periods = [...columns, year];
    const grid:Map<string,Map<string,BrokerMetrics>> = buildDynamicsExtrasGrid(portfolioTree ? categories.filter(p => !p.source) : categories,periods,rows);
    if (!portfolioTree) return grid;
    for (const p of categories) {
      const groups = new Map<string,typeof p.items>();
      for (const i of p.items) {
        const k=i.assetKind ?? "Вид не определён";
        groups.set(k,[...(groups.get(k)??[]),i]);
      }
      for (const k of p.allocationTotals?.keys()??[]) if (!groups.has(k)) groups.set(k,[]);
      for (const [kind,items] of groups) {
        grid.set(JSON.stringify([p.id,kind]),new Map(periods.map(col=>[col.id,p.source
          ? brokerMetrics(p.source,items,col) : aggregateDynamicsExtras(items,col)])));
      }
      const source=p.source;
      if (!source) continue;
      grid.set("cat-"+p.id,new Map(periods.map(col=>[col.id,brokerMetrics(source,p.items,col,true)])));
      for (const i of p.items) grid.set(i.id,new Map(periods.map(col=>[col.id,brokerMetrics(source,[i],col)])));
    }
    const totals = new Map<string,BrokerMetrics>();
    for (const col of periods) {
      const parts = categories.map(p => grid.get("cat-"+p.id)?.get(col.id) ?? {profit:null,profitability:null});
      const metrics: BrokerMetrics = combineReturns(parts);
      // Preserve original-currency receipts until the display currency is chosen.
      if (parts.some(part => part.payoutAmounts)) {
        const amounts = new Map<string,number>();
        for (const part of parts) {
          const values = part.payoutAmounts ?? (part.profit == null ? [] : [["rub",part.profit]] as const);
          for (const [code,n] of values) amounts.set(code,(amounts.get(code) ?? 0)+n);
        }
        metrics.payoutAmounts = amounts;
      }
      totals.set(col.id,metrics);
    }
    grid.set("total",totals);
    return grid;
  }, [categories, columns, rows, director, portfolioTree]);

  const sizing = useTableColumns("wealth-dynamics-widths", key => {
    if (key === "asset") return 200;
    if (key === "note") return 180;
    if (key === "annual-roi") return 128;
    return key.endsWith(":value") ? 128 : 108;
  });
  const columnKeys = ["asset", ...columns.flatMap(col=>subcolumns.map(([sub])=>col.id+":"+sub)), "annual-roi", "note"];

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
            Результат за период включает изменение стоимости и фактические выплаты с учётом операций. Суммы в {fx.currency}. Нажми на ROI, чтобы увидеть результат и базу в рублях.
          </p>
          <details className="mt-2 max-w-2xl text-xs text-slate-400"><summary className="cursor-pointer text-cyan-300">Как считается ROI</summary>
            <p className="mt-2">Для счёта результат равен конечной стоимости минус начальная стоимость и пополнения плюс выводы.
              Для бумаги из изменения стоимости вычитаются покупки, прибавляются продажи и фактические выплаты с учётом комиссий и удержаний.
              ROI равен результату, делённому на начальную стоимость плюс вложения за период, умноженному на 100%.
              Например, при базе 10 000 ₽ и результате −500 ₽ ROI составляет −5%. Колонка за год охватывает доступные наблюдения в выбранном году.</p>
          </details>
        </div>
        <div role="group" aria-label="Поиск и фильтры динамики" className="min-w-0 sm:ml-auto">
          {list.fields}
        </div>
      </div>
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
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
          <table aria-label="Динамика по периодам" className="wealth-dynamics table-fixed border-separate border-spacing-0 text-sm tabular-nums"
            style={{width:columnKeys.reduce((sum,key)=>sum+sizing.width(key),0)}}>
            <colgroup>{columnKeys.map(key=><col key={key} style={{width:sizing.width(key)}}/>)}</colgroup>
            <thead className="sticky top-0 z-30 bg-slate-950">
              <tr className="border-b border-slate-800 bg-slate-950/80">
                <th
                  rowSpan={2}
                  className="relative md:sticky md:left-0 z-20 bg-slate-950/95 px-4 py-3 text-left font-medium text-slate-400 backdrop-blur-md"
                >
                  Категория / актив{sizing.handle("asset","Категория / актив")}
                </th>
                {columns.map((col) => {
                  const selected = col.id === selectedColumnId;
                  const isCurrent =
                    scale === "month" &&
                    col.calendarMonths.some((cm) => isCurrentCalendarMonth(cm, now));
                  return (
                    <th
                      key={col.id}
                      colSpan={subcolumns.length}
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
                <th rowSpan={2} scope="col" className="relative px-2 text-center text-xs text-violet-300"
                  title="Фактический результат в выбранном году от первой доступной базы. Пополнения и выводы исключены.">
                  ROI за год{sizing.handle("annual-roi","ROI за год")}
                </th>
                <th
                  rowSpan={2}
                  className="relative px-2 py-3 text-center text-xs font-medium text-slate-500"
                >
                  Примечание{sizing.handle("note","Примечание")}
                </th>
              </tr>
                <tr className="border-b border-slate-800 bg-slate-950/60">
                  {columns.flatMap(col=>subcolumns.map(([sub,label])=>{
                    const key = col.id+":"+sub;
                    const color = sub === "profit" ? "text-emerald-400" : sub === "roi" ? "text-violet-300" : "text-slate-400";
                    return <th key={key} scope="col" className={`relative px-2 py-1.5 text-center text-xs font-medium ${color}`}>
                      {label}{sizing.handle(key,col.label+" · "+label)}
                    </th>;
                  }))}
                </tr>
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
                    key={row.id} data-dynamics-row={row.id} data-kind={row.kind}
                    className={`border-b border-slate-800/50 transition ${rowClass(row)}`}
                  >
                    <td
                      className={`relative md:sticky md:left-0 z-10 break-words py-2.5 text-left backdrop-blur-md ${
                        row.kind === "total"
                          ? "bg-[#282319] px-4 font-semibold text-amber-100"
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
                        <Fragment key={col.id}>
                          <td className={`px-2 py-2 font-mono text-xs ${highlighted ? "bg-cyan-500/10 text-cyan-100" : "text-slate-300"}`}>
                            {fx.plain(row.months[col.id])}
                          </td>
                          <td className="px-2 py-2 font-mono text-xs text-emerald-300/90">
                            {cellExtras?.payoutAmounts ? fx.plain(fx.total(cellExtras.payoutAmounts),fx.currency) : fx.plain(cellExtras?.profit)}
                          </td>
                          <td data-period-roi={col.id} data-roi-value={cellExtras?.profitability ?? undefined}
                            className="px-2 py-2 font-mono text-xs text-violet-300/90">
                            {cellExtras?.gain == null ? "—" : <details className="wealth-roi" data-no-drag-scroll>
                              <summary title="Результат с учётом выплат и операций">{fx.plain(cellExtras.gain)}</summary>
                              <small>Доходность периода {formatPercent(cellExtras.profitability)}. {cellExtras.roiBasis}</small>
                            </details>}
                          </td>
                        </Fragment>
                      );
                    })}
                    <td data-year-roi={selectedYear} data-roi-value={rowExtras?.get("annual-roi")?.profitability ?? undefined}
                      className="px-2 py-2 text-xs tabular-nums text-violet-300">
                      <ReturnCell metric={rowExtras?.get("annual-roi")}/>
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-400">
                      {[row.note,rowExtras?.get("annual-roi")?.roiBasis].filter(Boolean).join(" · ")}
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
