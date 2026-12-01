import { useDirectorValues } from "../../services/directorValues";
import { Fragment, useEffect, useRef, useMemo, useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { BUDGET_MONTHS, type BudgetTableRow } from "../../data/budget2025";
import { useBudget } from "../../context/BudgetContext";
import { deleteBudgetCategory, saveBudgetCategory } from "../../services/budgetCatalog";
import { getCurrentBudgetContext } from "../../utils/budgetMonth";
import { isBudgetRowCollapsible, isBudgetRowVisible } from "../../utils/budgetGrouping";
import {
  buildBudgetMonthDonutDataForContext,
  toDonutSlices,
} from "../../utils/budgetMonthDonuts";
import { ensurePlanSnapshot } from "../../utils/budgetPlanSnapshots";
import { findLastDescendantIndex, rowCanHaveSubLines } from "../../utils/budgetRowOps";
import { BALANCE_ROW_ID } from "../../utils/budgetRollups";
import { DragScrollArea } from "../ui/DragScrollArea";
import { BudgetPlanCell } from "./BudgetPlanCell";
import { EditableBudgetLabel } from "./EditableBudgetLabel";
import { PlanFactDonut } from "./PlanFactDonut";
import { YearStepper } from "../ui/YearStepper";

function formatCell(value: number | null): string {
  if (value === null) return "—";
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);
}

import { bankFactLines, operationHistoryUrl } from "./bankFactLines";
import { budgetMonthKey, useOperationFact } from "./useOperationFact";

import { BudgetRowGrip } from "./BudgetRowGrip";
import { budgetHierarchy } from "../../utils/budgetRowOrder";
import { useBudgetColumns } from "./BudgetColumns";

export function Budget2025Table({rows, actualRows, fact}:{rows:BudgetTableRow[]; actualRows:BudgetTableRow[]; fact:ReturnType<typeof useOperationFact>}) {
  const {
    catalog, years, orderSiblings,
    selectedYear,
    setSelectedYear,
    selectedMonthIndex,
    setSelectedMonthIndex,
    rows: planRows,

    renameBudgetRow,
    catalogStatus,
  } = useBudget();
  const hierarchy = useMemo(() => budgetHierarchy(rows), [rows]);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [parent,setParent] = useState<string|null>(null);
  const [title,setTitle] = useState("");
  const [deleting,setDeleting] = useState<string|null>(null);
  const confirmation = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (deleting) confirmation.current?.focus(); },[deleting]);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const sectionFor = (id:string) => rows.slice(0,rows.findIndex(r=>r.id===id)+1).reverse().find(r=>r.kind==="section")?.id;

  const [selectedId, setSelectedId] = useState<string|null>(null);
  const selected = rows.find(r => r.id === selectedId);
  const columns = useBudgetColumns();
  const canAdd = selected && !selected.id.startsWith("portfolio:") && rowCanHaveSubLines(selected) && ["income","expenses"].includes(sectionFor(selected.id) ?? "");
  const canDelete = selected && !selected.id.startsWith("portfolio:") && selected.kind !== "section" && !["inc-unmapped","exp-unmapped","plan-inc-unmapped","plan-exp-unmapped"].includes(selected.id);
  const addLabel = selected?.kind === "section" ? "Добавить новую категорию" : "Добавить подкатегорию";
  function select(id:string) {
    if (saving || id === selectedId) return;
    setSelectedId(id); setParent(null); setDeleting(null); setError("");
  }

  const currentCtx = getCurrentBudgetContext();
  const isCurrentFiscalYear = currentCtx !== null && currentCtx.fiscalYear === selectedYear;

  const monthKey=budgetMonthKey(selectedYear,selectedMonthIndex);
  const monthDonuts = useMemo(
    () => buildBudgetMonthDonutDataForContext(selectedYear, selectedMonthIndex, planRows, true),
    [selectedYear, selectedMonthIndex, planRows],
  );
  const [view,setView] = useState<"fact"|"plan">("fact");
  const plan = useMemo(()=>new Map(planRows.map(row=>[row.id,row])),[planRows]);
  const actual = useMemo(()=> new Map(actualRows.map(row=>[row.id,row])),[actualRows]);
  const confirmations = useDirectorValues().filter(v=>v.scope==="budget" && v.metric==="fact" && v.month===monthKey);
  const factTitle = "Факт за месяц";

  const categoryFact = bankFactLines(rows, fact.rows ?? []);
  const bankSlices=(incoming:boolean)=>(fact.rows??[]).filter(r=>r.incoming===incoming).map((r,i)=>({name:r.name,value:r.kopecks/100,color:["#22d3ee","#4ade80","#a78bfa","#fbbf24","#fb7185"][i%5]!}));
  const factByCategory = new Map((fact.rows ?? []).map(r => [r.category, r]));


  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleMonthClick = (index: number) => {
    setSelectedMonthIndex(index);
    if (isCurrentFiscalYear && currentCtx && index === currentCtx.monthIndex) {
      ensurePlanSnapshot(selectedYear, index, planRows);
    }
  };

  const minBudgetYear = Math.min(...years);
  const maxBudgetYear = Math.max(...years);

  const handleYearChange = (year: number) => {
    setSelectedId(null); setParent(null); setDeleting(null);
    setSelectedYear(year);
    const ctx = getCurrentBudgetContext();
    if (ctx && ctx.fiscalYear === year) {
      setSelectedMonthIndex(ctx.monthIndex);
    } else {
      setSelectedMonthIndex(0);
    }
  };

  const keys = ["Статья", "Факт", ...BUDGET_MONTHS];

  return (
    <div className="space-y-4">
      {confirmations.length>0 && <details className="text-sm text-slate-400"><summary>Ручная сверка · {BUDGET_MONTHS[selectedMonthIndex]}</summary>
        {confirmations.map(v=><div key={v.target}>{catalog.find(c=>c.id===v.target)?.title ?? v.target} · {formatCell(v.amount)} ₽</div>)}
      </details>}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
        <div className="budget-toolbar">
          <div role="group" aria-label="Значения по месяцам" className="wealth-budget-mode">
            {(["fact","plan"] as const).map(value=><button type="button" key={value} aria-pressed={view===value}
              className="rounded-md px-3 py-1.5 text-sm" onClick={()=>setView(value)}>
              {value==="fact"?"Факт по операциям":"План по месяцам"}</button>)}
          </div>

          <label className="budget-month-picker lg:hidden"><span className="sr-only">Месяц бюджета</span>
            <select value={selectedMonthIndex} onChange={event => handleMonthClick(Number(event.target.value))} className="rounded-lg border border-slate-700 bg-slate-950 p-2">
              {BUDGET_MONTHS.map((month, index) => <option key={month} value={index}>{month}</option>)}
            </select>
          </label>
          <div className="ml-auto flex items-center gap-2" role="group" aria-label="Управление таблицей бюджета">
            <button type="button" title={addLabel} aria-label={addLabel} disabled={!canAdd || saving || !!catalogStatus}
              className="rounded-lg border border-slate-700 p-2 text-cyan-300 disabled:opacity-30"
              onClick={() => {
                if (!selected) return;
                setParent(selected.id); setDeleting(null); setTitle(""); setError("");
                setCollapsed(prev => { const next=new Set(prev); next.delete(selected.id); return next; });
              }}><Plus size={18}/></button>
            <button type="button" title="Удалить категорию" aria-label="Удалить выбранную категорию" disabled={!canDelete || saving || !!catalogStatus}
              className="rounded-lg border border-slate-700 p-2 text-rose-300 disabled:opacity-30"
              onClick={() => { setParent(null); setDeleting(selectedId); setError(""); }}><Trash2 size={18}/></button>
          <YearStepper
            year={selectedYear}
            onYearChange={handleYearChange}
            minYear={minBudgetYear}
            maxYear={maxBudgetYear}
          />
          </div>
        </div>
        <DragScrollArea axis="x" role="region" label="Прокрутка таблицы бюджета" className="budget-scroll relative isolate max-h-[72dvh] min-w-0">
          <table role="table" aria-label="Бюджет по статьям" className="budget-grid table-fixed border-collapse whitespace-nowrap text-center text-sm"
            style={{width:keys.reduce((sum,k) => sum+columns.width(k),0)}}>
            <colgroup>{keys.map(key => <col key={key} style={{width:columns.width(key)}}/>)}</colgroup>
            <thead className="sticky top-0 z-20 bg-slate-950">
              <tr className="border-b border-slate-800">
                <th className="relative lg:sticky lg:left-0 z-10 bg-slate-950 px-3 py-2 text-center text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Статья{columns.handle("Статья")}
                </th>
                {<th scope="col" aria-label={`${factTitle} · ${BUDGET_MONTHS[selectedMonthIndex]}`} className="relative px-2 text-center text-xs text-cyan-200">
                  <span className="block whitespace-normal py-1">{factTitle} · {BUDGET_MONTHS[selectedMonthIndex]}</span>{columns.handle("Факт")}
                </th>}
                {BUDGET_MONTHS.map((month, index) => {
                  const isCurrent =
                    isCurrentFiscalYear &&
                    currentCtx?.monthIndex === index;
                  const selected = index === selectedMonthIndex;
                  return (
                    <th key={month} className="relative px-1 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleMonthClick(index)}
                        className={`w-full rounded-md px-1 py-1.5 text-[11px] font-medium transition-colors ${
                          selected
                            ? "bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-500/40"
                            : isCurrent
                              ? "text-cyan-400 hover:bg-cyan-500/10"
                              : "text-slate-500 hover:bg-slate-800/80 hover:text-slate-300"
                        }`}
                        aria-pressed={selected}
                        aria-label={`Месяц ${month}`}
                      >
                        {month}
                      </button>{columns.handle(month)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => {
                if (!isBudgetRowVisible(rows, rowIndex, collapsed)) return null;
                const parentId = hierarchy.parents.get(row.id);
                const siblings = parentId ? hierarchy.children.get(parentId)! : [];
                const isBalance = row.id === BALANCE_ROW_ID;
                const collapsible = !isBalance && isBudgetRowCollapsible(row);
                const flow = sectionFor(row.id) === "income" ? "income" : "expense";
                const fallbackId = flow === "income" ? "inc-unmapped" : "exp-unmapped";
                const fallbackTitle = catalog.find(c => c.id === fallbackId)?.title ?? (flow === "income" ? "Неразмеченный доход" : "Неразмеченный расход");
                const isCollapsed = collapsed.has(row.id);
                const directFact = factByCategory.get(row.id);
                const labelClassName =
                  row.kind === "section"
                    ? "font-semibold text-slate-200"
                    : row.kind === "group"
                      ? "font-medium text-slate-300"
                      : "text-slate-400";

                return (
                  <Fragment key={row.id}>
                  <tr data-budget-row={row.id} data-selected={selectedId === row.id} tabIndex={0}
                    onFocus={e => { if (e.target.matches(":focus-visible")) select(row.id); }} onClick={() => select(row.id)}
                    onKeyDown={e => { if (e.target === e.currentTarget && (e.key === " " || e.key === "Enter")) {e.preventDefault(); select(row.id);} }}
                    className={`border-b border-slate-800/40 ${
                      row.highlight ? "bg-cyan-500/5" : ""
                    }`}
                  >
                    <td
                        className={`lg:sticky lg:left-0 z-10 cursor-text bg-slate-950 px-3 py-1.5 ${
                        row.highlight ? "bg-cyan-500/5" : ""
                      }`}
                      title={row.label}
                    >
                      <span className="inline-flex items-center gap-1">
                        {parentId && siblings.length > 1 && <BudgetRowGrip rowId={row.id} label={row.label}
                          siblings={siblings.map(sibling=>sibling.id)} move={ids=>orderSiblings(parentId,ids)} />}
                        {collapsible ? (
                          <button
                            type="button"
                            onClick={() => toggleCollapse(row.id)}
                            className="text-slate-500 hover:text-cyan-400"
                            aria-expanded={!isCollapsed}
                            aria-label={isCollapsed ? "Развернуть" : "Свернуть"}
                          >
                            <span aria-hidden className="wealth-chevron" />
                          </button>
                        ) : (
                          <span className="inline-block w-4" />
                        )}

                        {row.id.startsWith("portfolio:") ? <span className={labelClassName} title={row.id.startsWith("portfolio:in:") ? "Полученные выплаты и возвраты по портфелю за месяц." : "Фактически списанные налоги, комиссии и другие удержания за месяц."}>{row.label} <small>· справочно</small></span> : <EditableBudgetLabel
                          row={row}
                          className={labelClassName}
                          onRename={async (id, label) => {
                            const linked = catalog.find(entry => entry.id === id);
                            if (linked) await saveBudgetCategory(label, linked.flow, id, true);
                            else renameBudgetRow(id, label);
                          }}
                        />}
                      </span>
                    </td>
                    {<td className="px-2 py-1 text-center tabular-nums text-cyan-200">
                      {isBalance ? (fact.rows ? formatCell(fact.income - fact.expense) : "—") : row.id.startsWith("portfolio:") ? formatCell(row.months[selectedMonthIndex] ?? null) : directFact && !directFact.director && categoryFact.totals.get(row.id) === directFact.kopecks ?
                        <a className="underline" href={operationHistoryUrl(monthKey, directFact.incoming, directFact.category)}>
                          {(directFact.kopecks / 100).toLocaleString("ru-RU")}</a> :
                        formatCell(actual.get(row.id)?.months[selectedMonthIndex] ?? null)}
                    </td>}
                    {(row.id.startsWith("portfolio:") ? row.months : (view==="fact" ? actual : plan).get(row.id)?.months ?? row.months).map((value, monthIndex) => (
                      <td
                        key={monthIndex}
                        className="px-2 py-1 text-center font-mono tabular-nums text-slate-300"
                      >
                        {view === "plan" && row.id.startsWith("portfolio:") ? "—" :
                          view === "plan" && row.kind === "line" ? <BudgetPlanCell
                            key={selectedYear} target={row.id.startsWith("plan-") ? row.id.slice(5) : row.id}
                            month={budgetMonthKey(selectedYear,monthIndex)}
                            label={`План · ${row.label} · ${BUDGET_MONTHS[monthIndex]}`}
                            value={value} formatted={formatCell(value)} /> : formatCell(value)}
                      </td>
                    ))}
                  </tr>
                  {deleting === row.id && <tr><td colSpan={2 + BUDGET_MONTHS.length} className="bg-slate-950 p-3">
                    <div className="sticky left-0 max-w-xs whitespace-normal space-y-2 text-sm">
                      <p>Удалить «{row.label}»{rows[rowIndex+1] && rows[rowIndex+1]!.indent > row.indent ? " с подкатегориями" : ""}?
                        {" "}Операции и суммы перейдут в «{fallbackTitle}».</p>
                      <button type="button" ref={confirmation} disabled={saving} className="rounded bg-rose-950 px-3 py-1.5 text-rose-200" onClick={async () => {
                        if (saving) return;
                        setSaving(true); setError("");
                        try {
                          const end = findLastDescendantIndex(rows, rowIndex);
                          await deleteBudgetCategory(row.id, flow, rows.slice(rowIndex+1, end+1).map(child => child.id));
                          setDeleting(null);
                        } catch (err) { setError(err instanceof Error ? err.message : "Не удалось удалить категорию"); }
                        finally { setSaving(false); }
                      }}>Удалить</button>
                      <button type="button" disabled={saving} className="ml-2 px-3 py-1.5" onClick={() => setDeleting(null)}>Отмена</button>
                      {error && <p role="alert" className="text-rose-300">{error}</p>}
                    </div>
                  </td></tr>}
                  {parent === row.id && <tr data-budget-draft={row.id} className="border-b border-cyan-900/50 bg-cyan-950/20">
                    <td data-no-drag-scroll className="bg-slate-950 py-2 pr-2 lg:sticky lg:left-0" style={{paddingLeft: 12 + (row.indent + 1) * 16}}>
                      <form className="flex items-center gap-1" onSubmit={async event => {
                        event.preventDefault();
                        if (saving || !title.trim()) return;
                        setSaving(true); setError("");
                        try {
                          await saveBudgetCategory(title.trim(), sectionFor(parent) === "income" ? "income" : "expense", undefined, false, parent);
                          setParent(null);
                        } catch (err) { setError(err instanceof Error ? err.message : "Не удалось сохранить категорию"); }
                        finally { setSaving(false); }
                      }}>
                        <input autoFocus required maxLength={100} aria-label="Название новой категории" disabled={saving}
                          placeholder={row.kind === "section" ? "Новая категория" : "Новая подкатегория"}
                          className="w-36 rounded border border-cyan-500/60 bg-slate-900 px-2 py-1 outline-cyan-400"
                          value={title} onChange={e => setTitle(e.target.value)}
                          onKeyDown={e => { if (e.key === "Escape") setParent(null); }}/>
                        <button type="submit" aria-label="Сохранить категорию" disabled={saving || !title.trim()} className="rounded p-1.5 text-cyan-300 disabled:opacity-40"><Check size={16}/></button>
                        <button type="button" aria-label="Отменить создание" disabled={saving} className="rounded p-1.5 text-slate-400" onClick={() => setParent(null)}><X size={16}/></button>
                      </form>
                      {error && <p role="alert" className="mt-1 text-xs text-rose-300">{error}</p>}
                    </td>
                    <td colSpan={BUDGET_MONTHS.length + 1} />
                  </tr>}
                  </Fragment>
                );
              })}
              {categoryFact.unmatched.map(entry => <tr key={(entry.category ?? "unknown") + entry.incoming}>
                <td className="lg:sticky lg:left-0 bg-slate-950 px-3 py-1">
                  <a className="text-cyan-300 underline" href={operationHistoryUrl(monthKey, entry.incoming, entry.category)}>
                    {entry.name} · {entry.incoming ? "доход" : "расход"}
                  </a>
                </td>
                <td className="px-2 text-center tabular-nums"><a className="underline" href={operationHistoryUrl(monthKey, entry.incoming, entry.category)}>
                  {(entry.kopecks / 100).toLocaleString("ru-RU")}</a></td>
                <td colSpan={12}></td>
              </tr>)}
            </tbody>
          </table>
        </DragScrollArea>
        <p className="mt-2 text-xs text-slate-400">Портфели показаны справочно. Итоги факта включают только операции бюджета.</p>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-4">
          <PlanFactDonut
            title={`Доходы · ${BUDGET_MONTHS[selectedMonthIndex]}`}
            planLabel="План"
            factLabel="Факт"
            planTotal={monthDonuts.income.planTotal}
            factTotal={fact.income}
            planSlices={toDonutSlices(monthDonuts.income.slices, "plan")}
            factSlices={
              bankSlices(true)
            }
            showFact={!!fact.rows && monthDonuts.phase!=="future"}
          />
          <PlanFactDonut
            title={`Расходы · ${BUDGET_MONTHS[selectedMonthIndex]}`}
            planLabel="План"
            factLabel="Факт"
            planTotal={monthDonuts.expense.planTotal}
            factTotal={fact.expense}
            planSlices={toDonutSlices(monthDonuts.expense.slices, "plan")}
            factSlices={
              bankSlices(false)
            }
            showFact={!!fact.rows && monthDonuts.phase!=="future"}
          />
        </div>
      </div>

    </div>
  );
}
