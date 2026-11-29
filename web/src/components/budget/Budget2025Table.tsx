import { useDirectorValues } from "../../services/directorValues";
import { Fragment, useMemo, useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { BUDGET_MONTHS } from "../../data/budget2025";
import { useBudget } from "../../context/BudgetContext";
import { deleteBudgetCategory, saveBudgetCategory } from "../../services/budgetCatalog";
import { getCurrentBudgetContext } from "../../utils/budgetMonth";
import { isBudgetRowCollapsible, isBudgetRowVisible } from "../../utils/budgetGrouping";
import {
  buildBudgetMonthDonutDataForContext,
  toDonutSlices,
} from "../../utils/budgetMonthDonuts";
import { ensurePlanSnapshot, shouldShowFactDonut } from "../../utils/budgetPlanSnapshots";
import { findLastDescendantIndex, rowCanHaveSubLines } from "../../utils/budgetRowOps";
import { BALANCE_ROW_ID } from "../../utils/budgetRollups";
import { DragScrollArea } from "../ui/DragScrollArea";
import { EditableBudgetLabel } from "./EditableBudgetLabel";
import { PlanFactDonut } from "./PlanFactDonut";
import { YearStepper } from "../ui/YearStepper";

function formatCell(value: number | null): string {
  if (value === null) return "—";
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);
}

import { bankFactLines, operationHistoryUrl } from "./bankFactLines";
import { budgetMonthKey, useOperationFact } from "./useOperationFact";

export function Budget2025Table() {
  const {
    catalog, years,
    selectedYear,
    setSelectedYear,
    selectedMonthIndex,
    setSelectedMonthIndex,
    rows,

    renameBudgetRow,
    catalogStatus,
  } = useBudget();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [parent,setParent] = useState<string|null>(null);
  const [title,setTitle] = useState("");
  const [deleting,setDeleting] = useState<string|null>(null);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const sectionFor = (id:string) => rows.slice(0,rows.findIndex(r=>r.id===id)+1).reverse().find(r=>r.kind==="section")?.id;

  const currentCtx = getCurrentBudgetContext();
  const isCurrentFiscalYear = currentCtx !== null && currentCtx.fiscalYear === selectedYear;

  const monthKey=budgetMonthKey(selectedYear,selectedMonthIndex);
  const hasDirectorPlan = useDirectorValues().some(v=>v.scope==="budget" && v.metric==="plan" && v.month===monthKey);
  const monthDonuts = useMemo(
    () => buildBudgetMonthDonutDataForContext(selectedYear, selectedMonthIndex, rows, hasDirectorPlan),
    [selectedYear, selectedMonthIndex, rows, hasDirectorPlan],
  );
  const fact=useOperationFact(monthKey);
  const adjusted = fact.rows?.some(r=>r.director);
  const factTitle = adjusted ? "Факт со сверкой" : "Факт по банкам";
  const useBank=monthKey>="2026-11" || !!adjusted;
  const hasFactColumn = useBank || Boolean(fact.rows?.length);
  const categoryFact = bankFactLines(rows, fact.rows ?? []);
  const bankSlices=(incoming:boolean)=>(fact.rows??[]).filter(r=>r.incoming===incoming).map((r,i)=>({name:r.name,value:r.kopecks/100,color:["#22d3ee","#4ade80","#a78bfa","#fbbf24","#fb7185"][i%5]!}));
  const factByCategory = new Map((fact.rows ?? []).map(r => [r.category, r]));
  const showFactDonut = shouldShowFactDonut(monthDonuts.phase);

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
      ensurePlanSnapshot(selectedYear, index, rows);
    }
  };

  const minBudgetYear = Math.min(...years);
  const maxBudgetYear = Math.max(...years);

  const handleYearChange = (year: number) => {
    setSelectedYear(year);
    const ctx = getCurrentBudgetContext();
    if (ctx && ctx.fiscalYear === year) {
      setSelectedMonthIndex(ctx.monthIndex);
    } else {
      setSelectedMonthIndex(0);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-xs text-slate-500">
          Двойной клик по названию — переименовать. «+» добавляет категорию или подкатегорию. Суммы в рублях.
        </p>
        <label className="flex items-center gap-2 text-sm text-slate-300 lg:hidden">Месяц бюджета
          <select value={selectedMonthIndex} onChange={event => handleMonthClick(Number(event.target.value))} className="rounded-lg border border-slate-700 bg-slate-950 p-2">
            {BUDGET_MONTHS.map((month, index) => <option key={month} value={index}>{month}</option>)}
          </select>
        </label>
        <YearStepper
          year={selectedYear}
          onYearChange={handleYearChange}
          minYear={minBudgetYear}
          maxYear={maxBudgetYear}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <DragScrollArea className="min-w-0 lg:col-span-8">
          <table role="table" aria-label="Бюджет по статьям" className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800">
                <th className="lg:sticky lg:left-0 z-10 bg-slate-950 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Статья
                </th>
                {hasFactColumn && <th scope="col" aria-label={`${factTitle} · ${BUDGET_MONTHS[selectedMonthIndex]}`} className="min-w-28 px-2 text-right text-xs text-cyan-200">
                  {factTitle} · {BUDGET_MONTHS[selectedMonthIndex]}
                </th>}
                {BUDGET_MONTHS.map((month, index) => {
                  const isCurrent =
                    isCurrentFiscalYear &&
                    currentCtx?.monthIndex === index;
                  const selected = index === selectedMonthIndex;
                  return (
                    <th key={month} className="px-1 py-2 text-center">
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
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => {
                if (!isBudgetRowVisible(rows, rowIndex, collapsed)) return null;
                const isBalance = row.id === BALANCE_ROW_ID;
                const collapsible = !isBalance && isBudgetRowCollapsible(row);
                const addLabel = row.kind === "section" ? "Добавить новую категорию" : "Добавить подкатегорию";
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
                  <tr data-budget-row={row.id}
                    className={`border-b border-slate-800/40 ${
                      row.highlight ? "bg-cyan-500/5" : ""
                    }`}
                  >
                    <td
                        data-no-drag-scroll
                        className={`lg:sticky lg:left-0 z-10 cursor-text bg-slate-950 px-3 py-1.5 ${
                        row.highlight ? "bg-cyan-500/5" : ""
                      }`}
                      style={{ paddingLeft: `${12 + row.indent * 16}px` }}
                    >
                      <span className="inline-flex items-center gap-1">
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

                        <EditableBudgetLabel
                          row={row}
                          className={labelClassName}
                          onRename={async (id, label) => {
                            const linked = catalog.find(entry => entry.id === id);
                            if (linked) await saveBudgetCategory(label, linked.flow, id, true);
                            else renameBudgetRow(id, label);
                          }}
                        />
                        {rowCanHaveSubLines(row) && ["income","expenses"].includes(sectionFor(row.id) ?? "") && (
                          <button
                            type="button"
                            title={addLabel}
                            disabled={saving}
                            onClick={() => {
                              setDeleting(null); setParent(row.id); setTitle(""); setError("");
                              setCollapsed(previous => { const next = new Set(previous); next.delete(row.id); return next; });
                            }}
                            className="ml-1 rounded p-0.5 text-slate-600 hover:text-cyan-400"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {row.kind !== "section" && !["inc-unmapped","exp-unmapped","plan-inc-unmapped","plan-exp-unmapped"].includes(row.id) && (
                          <button
                            type="button"
                            title="Удалить категорию" aria-label={"Удалить категорию «" + row.label + "»"}
                            disabled={saving || !!catalogStatus}
                            onClick={() => { setParent(null); setDeleting(row.id); setError(""); }}
                            className="ml-0.5 inline-flex min-h-8 min-w-8 items-center justify-center rounded text-slate-400 hover:bg-rose-950 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </span>
                    </td>
                    {hasFactColumn && <td className="px-2 py-1 text-right tabular-nums text-cyan-200">
                      {isBalance ? (fact.rows ? formatCell(fact.income - fact.expense) : "—") : directFact && !directFact.director && categoryFact.totals.get(row.id) === directFact.kopecks ?
                        <a className="underline" href={operationHistoryUrl(monthKey, directFact.incoming, directFact.category)}>
                          {(directFact.kopecks / 100).toLocaleString("ru-RU")}</a> :
                        categoryFact.totals.has(row.id) ? (categoryFact.totals.get(row.id)! / 100).toLocaleString("ru-RU") : "—"}
                    </td>}
                    {row.months.map((value, monthIndex) => (
                      <td
                        key={monthIndex}
                        className="px-2 py-1 text-right font-mono tabular-nums text-slate-300"
                      >
                        {formatCell(value)}
                      </td>
                    ))}
                  </tr>
                  {deleting === row.id && <tr><td colSpan={1 + BUDGET_MONTHS.length + Number(hasFactColumn)} className="bg-slate-950 p-3">
                    <div className="max-w-xs space-y-2 text-sm">
                      <p>Удалить «{row.label}»{rows[rowIndex+1] && rows[rowIndex+1]!.indent > row.indent ? " с подкатегориями" : ""}?
                        {" "}Операции и суммы перейдут в «{fallbackTitle}».</p>
                      <button type="button" disabled={saving} className="rounded bg-rose-950 px-3 py-1.5 text-rose-200" onClick={async () => {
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
                    <td colSpan={BUDGET_MONTHS.length + (hasFactColumn ? 1 : 0)} />
                  </tr>}
                  </Fragment>
                );
              })}
              {hasFactColumn && categoryFact.unmatched.map(entry => <tr key={(entry.category ?? "unknown") + entry.incoming}>
                <td className="lg:sticky lg:left-0 bg-slate-950 px-3 py-1">
                  <a className="text-cyan-300 underline" href={operationHistoryUrl(monthKey, entry.incoming, entry.category)}>
                    {entry.name} · {entry.incoming ? "доход" : "расход"}
                  </a>
                </td>
                <td className="px-2 text-right tabular-nums"><a className="underline" href={operationHistoryUrl(monthKey, entry.incoming, entry.category)}>
                  {(entry.kopecks / 100).toLocaleString("ru-RU")}</a></td>
                <td colSpan={12}></td>
              </tr>)}
            </tbody>
          </table>
        </DragScrollArea>

        <div className="flex flex-col gap-4 lg:col-span-4">
          <PlanFactDonut
            title={`Доходы · ${BUDGET_MONTHS[selectedMonthIndex]}`}
            planLabel="План"
            factLabel={adjusted?"Факт · сверено директором":useBank?"Факт · SMS":"Факт"}
            planTotal={monthDonuts.income.planTotal}
            factTotal={useBank?fact.income:monthDonuts.income.factTotal}
            planSlices={toDonutSlices(monthDonuts.income.slices, "plan")}
            factSlices={
              useBank ? bankSlices(true) : showFactDonut ? toDonutSlices(monthDonuts.income.slices, "fact") : []
            }
            showFact={useBank ? !!fact.rows && monthDonuts.phase!=="future" : showFactDonut}
          />
          <PlanFactDonut
            title={`Расходы · ${BUDGET_MONTHS[selectedMonthIndex]}`}
            planLabel="План"
            factLabel={adjusted?"Факт · сверено директором":useBank?"Факт · SMS":"Факт"}
            planTotal={monthDonuts.expense.planTotal}
            factTotal={useBank?fact.expense:monthDonuts.expense.factTotal}
            planSlices={toDonutSlices(monthDonuts.expense.slices, "plan")}
            factSlices={
              useBank ? bankSlices(false) : showFactDonut ? toDonutSlices(monthDonuts.expense.slices, "fact") : []
            }
            showFact={useBank ? !!fact.rows && monthDonuts.phase!=="future" : showFactDonut}
          />
        </div>
      </div>

    </div>
  );
}
