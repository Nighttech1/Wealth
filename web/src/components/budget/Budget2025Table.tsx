import { useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { BUDGET_MONTHS } from "../../data/budget2025";
import { useBudget } from "../../context/BudgetContext";
import { saveBudgetCategory } from "../../services/budgetCatalog";
import { useSettings } from "../../context/SettingsContext";
import { askBudgetAi } from "../../services/aiAssistant";
import { getCurrentBudgetContext } from "../../utils/budgetMonth";
import { isBudgetRowCollapsible, isBudgetRowVisible } from "../../utils/budgetGrouping";
import {
  buildBudgetMonthDonutDataForContext,
  toDonutSlices,
} from "../../utils/budgetMonthDonuts";
import { ensurePlanSnapshot, shouldShowFactDonut } from "../../utils/budgetPlanSnapshots";
import { rowCanHaveSubLines, rowCanRename, rowHasEditableCells } from "../../utils/budgetRowOps";
import { AiChatPanel } from "../ui/AiChatPanel";
import { DragScrollArea } from "../ui/DragScrollArea";
import { MoneyInput } from "../ui/MoneyInput";
import { EditableBudgetLabel } from "./EditableBudgetLabel";
import { PlanFactDonut } from "./PlanFactDonut";
import { YearStepper } from "../ui/YearStepper";

function formatCell(value: number | null): string {
  if (value === null) return "—";
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(value);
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
    updateCell,
    applyAiRows,
    restoreRows,

    renameBudgetRow,
    removeBudgetRowById,
  } = useBudget();
  const { aiApiKey, aiApiBaseUrl, aiModel, aiTablePrompt } = useSettings();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const undoSnapshot = useRef<typeof rows | null>(null);
  const [parent,setParent] = useState<string|null>(null);
  const [title,setTitle] = useState("");
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const sectionFor = (id:string) => rows.slice(0,rows.findIndex(r=>r.id===id)+1).reverse().find(r=>r.kind==="section")?.id;
  const [canUndo, setCanUndo] = useState(false);

  const currentCtx = getCurrentBudgetContext();
  const isCurrentFiscalYear = currentCtx !== null && currentCtx.fiscalYear === selectedYear;

  const monthDonuts = useMemo(
    () => buildBudgetMonthDonutDataForContext(selectedYear, selectedMonthIndex, rows),
    [selectedYear, selectedMonthIndex, rows],
  );
  const monthKey=budgetMonthKey(selectedYear,selectedMonthIndex);
  const fact=useOperationFact(monthKey);
  const useBank=monthKey>="2026-11";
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
          Двойной клик по названию — переименовать. «+» у строки — подстрока; суммы родителя считаются
          автоматически. Нажмите месяц в шапке — справа донаты.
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

      {parent && <form className="glass-card flex flex-wrap items-end gap-3 p-4" onSubmit={async event=>{
        event.preventDefault(); if (saving) return;
        setSaving(true); setError("");
        try {
          await saveBudgetCategory(title.trim(),sectionFor(parent)==="income" ? "income" : "expense",undefined,false,parent);
          setCollapsed(old=>{const next=new Set(old);next.delete(parent);return next;});
          setParent(null);
        } catch (err) {setError(err instanceof Error ? err.message : "Не удалось сохранить статью");}
        finally {setSaving(false);}
      }}>
        <label className="grid gap-1 text-sm">Новая статья в «{rows.find(r=>r.id===parent)?.label}»
          <input autoFocus required maxLength={100} aria-label="Название новой статьи" className="rounded bg-slate-900 p-2" value={title} onChange={e=>setTitle(e.target.value)} /></label>
        <button disabled={saving || !title.trim()} className="rounded bg-cyan-800 px-4 py-2">Создать статью</button>
        <button type="button" disabled={saving} onClick={()=>setParent(null)}>Отмена</button>
        {error && <p role="alert">{error}</p>}
      </form>}
      <div className="grid gap-6 lg:grid-cols-12">
        <DragScrollArea className="min-w-0 lg:col-span-8">
          <table role="table" aria-label="Бюджет по статьям" className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800">
                <th className="lg:sticky lg:left-0 z-10 bg-slate-950 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Статья
                </th>
                {hasFactColumn && <th scope="col" aria-label={`Факт по банкам · ${BUDGET_MONTHS[selectedMonthIndex]}`} className="min-w-28 px-2 text-right text-xs text-cyan-200">
                  Факт по банкам · {BUDGET_MONTHS[selectedMonthIndex]}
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
                const collapsible = isBudgetRowCollapsible(row);
                const isCollapsed = collapsed.has(row.id);
                const directFact = factByCategory.get(row.id);
                const labelClassName =
                  row.kind === "section"
                    ? "font-semibold text-slate-200"
                    : row.kind === "group"
                      ? "font-medium text-slate-300"
                      : "text-slate-400";

                return (
                  <tr
                    key={row.id} data-budget-row={row.id}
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
                            aria-label={isCollapsed ? "Развернуть" : "Свернуть"}
                          >
                            {isCollapsed ? (
                              <ChevronRight className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </button>
                        ) : (
                          <span className="inline-block w-4" />
                        )}
                        {rowCanRename(row) ? (
                          <EditableBudgetLabel
                            row={row}
                            className={labelClassName}
                            onRename={(id, label) => {
                              const linked = catalog.find(entry => entry.id === id);
                              if (linked) void saveBudgetCategory(label, linked.flow, id, true).catch(err => window.alert(err.message));
                              else renameBudgetRow(id, label);
                            }}
                          />
                        ) : (
                          <span className={labelClassName}>{row.label}</span>
                        )}
                        {rowCanHaveSubLines(row) && ["income","expenses"].includes(sectionFor(row.id) ?? "") && (
                          <button
                            type="button"
                            title="Добавить подстроку"
                            onClick={() => {
                              setParent(row.id); setTitle(""); setError("");
                            }}
                            className="ml-1 rounded p-0.5 text-slate-600 hover:text-cyan-400"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {row.kind !== "section" && !catalog.some(entry => entry.id === row.id) && (
                          <button
                            type="button"
                            title="Удалить"
                            onClick={() => removeBudgetRowById(row.id)}
                            className="ml-0.5 rounded p-0.5 text-slate-600 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </span>
                    </td>
                    {hasFactColumn && <td className="px-2 py-1 text-right tabular-nums text-cyan-200">
                      {directFact && categoryFact.totals.get(row.id) === directFact.kopecks ?
                        <a className="underline" href={operationHistoryUrl(monthKey, directFact.incoming, directFact.category)}>
                          {(directFact.kopecks / 100).toLocaleString("ru-RU")}</a> :
                        categoryFact.totals.has(row.id) ? (categoryFact.totals.get(row.id)! / 100).toLocaleString("ru-RU") : "—"}
                    </td>}
                    {row.months.map((value, monthIndex) => (
                      <td
                        key={monthIndex}
                        className={`px-1 py-1 text-right ${
                          rowHasEditableCells(row) ? "bg-slate-900/20" : ""
                        }`}
                      >
                        {rowHasEditableCells(row) ? (
                          <MoneyInput
                            value={value === null ? "" : value}
                            onValueChange={(n) =>
                              updateCell(row.id, monthIndex, n === 0 ? null : n)
                            }
                            className="input-money w-full min-w-[4.75rem] rounded-md border border-slate-600/70 bg-slate-900/70 px-2 py-1 text-right text-sm text-slate-100 shadow-inner hover:border-cyan-500/40 focus:border-cyan-400 focus:bg-slate-950 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
                            aria-label={`${row.label}, ${BUDGET_MONTHS[monthIndex]}`}
                          />
                        ) : (
                          <span className="block px-1 py-0.5 font-mono tabular-nums text-slate-300">
                            {formatCell(value)}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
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
            factLabel={useBank?"Факт · SMS":"Факт"}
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
            factLabel={useBank?"Факт · SMS":"Факт"}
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

      <AiChatPanel
        title="ИИ-помощник бюджета"
        placeholder="Например: продукты 50000 май, зарплата гип 80000 июль"
        onSend={async (messages, fileTexts) => {
          undoSnapshot.current = rows.map((r) => ({ ...r, months: [...r.months] }));
          setCanUndo(true);
          const result = await askBudgetAi({
            apiKey: aiApiKey,
            apiBaseUrl: aiApiBaseUrl,
            model: aiModel,
            year: selectedYear,
            messages,
            rows,
            fileTexts,
            tablePromptBase: aiTablePrompt,
          });
          if (result.update?.rows?.length) {
            applyAiRows(result.update.rows);
          } else {
            undoSnapshot.current = null;
            setCanUndo(false);
          }
          return result.reply;
        }}
        onUndo={() => {
          if (undoSnapshot.current) {
            restoreRows(undoSnapshot.current);
            undoSnapshot.current = null;
            setCanUndo(false);
          }
        }}
        canUndo={canUndo}
      />
    </div>
  );
}
