import { Fragment, useMemo } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import {
  defaultPeriodLabel,
  emptyHistoryRow,
  type GoalHistoryRow,
  type GoalPeriodGranularity,
} from "../../data/mockFinancialGoals";
import { convertGoalRows } from "../../utils/goalGranularity";
import { applyAutomaticFacts } from "../../utils/planFactAutomation";
import { nextPeriodLabel } from "../../utils/periodSequence";
import { groupRowsByYear } from "../../utils/yearRowGroups";
import { useTableColumnVisibility } from "../../hooks/useTableColumnVisibility";
import { ColumnVisibilityToggle } from "../ui/ColumnVisibilityToggle";
import { DragScrollArea } from "../ui/DragScrollArea";
import { MoneyInput } from "../ui/MoneyInput";
import { ReadOnlyMoneyCell } from "../ui/ReadOnlyMoneyCell";

const PLAN_FACT_COLUMN_DEFAULTS = { plan: true, fact: true };
const PLAN_FACT_COLUMN_OPTIONS = [
  { id: "plan", label: "План (₽)" },
  { id: "fact", label: "Факт (₽)" },
];

const TH = "px-3 py-2 text-center text-xs text-slate-500";

const GRANULARITIES: { id: GoalPeriodGranularity; label: string }[] = [
  { id: "month", label: "Месяц" },
  { id: "quarter", label: "Квартал" },
  { id: "half_year", label: "Полгода" },
  { id: "year", label: "Год" },
];

interface PlanFactTableProps {
  title: string;
  rows: GoalHistoryRow[];
  granularity: GoalPeriodGranularity;
  onRowsChange: (rows: GoalHistoryRow[]) => void;
  onGranularityChange: (g: GoalPeriodGranularity) => void;
  lockPeriod?: boolean;
  actualInput?: boolean;
  expandedYears: Set<number>;
  onToggleYear: (year: number) => void;
}

export function PlanFactTable({
  title,
  rows,
  granularity,
  onRowsChange,
  onGranularityChange,
  lockPeriod = true,
  actualInput = false,
  expandedYears,
  onToggleYear,
}: PlanFactTableProps) {
  const [columns, setColumn, resetColumns] = useTableColumnVisibility(
    "finance-plan-fact-columns",
    PLAN_FACT_COLUMN_DEFAULTS,
  );

  const yearGroups = useMemo(() => groupRowsByYear(rows), [rows]);

  const visibleColCount = useMemo(
    () => 1 + (columns.plan ? 1 : 0) + (columns.fact ? 1 : 0) + 1,
    [columns],
  );

  const emit = (next: GoalHistoryRow[]) => {
    onRowsChange(actualInput ? next : applyAutomaticFacts(next));
  };

  const setGranularity = (g: GoalPeriodGranularity) => {
    if (g === granularity) return;
    onGranularityChange(g);
    emit(convertGoalRows(rows, granularity, g));
  };

  const addRow = () => {
    const last = rows.at(-1);
    const period = last
      ? nextPeriodLabel(granularity, last.period)
      : defaultPeriodLabel(granularity, 0);
    emit([...rows, { ...emptyHistoryRow(granularity, 0), period }]);
  };

  const renderDataRow = (row: GoalHistoryRow, index: number) => {
    const display = applyAutomaticFacts([row])[0]!;
    return (
      <tr key={`${row.period}-${index}`} className="border-t border-slate-800/40">
        <td className="w-8" />
        <td className="px-3 py-2 text-center">
          {lockPeriod ? (
            <span className="font-mono text-sm text-slate-400">{row.period}</span>
          ) : (
            <input
              value={row.period}
              onChange={(e) => {
                const next = [...rows];
                next[index] = { ...rows[index]!, period: e.target.value };
                emit(next);
              }}
              className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
            />
          )}
        </td>
        {columns.plan && (
          <td className="px-3 py-2 text-center">
            <MoneyInput
              value={rows[index]?.plan || ""}
              onValueChange={(n) => {
                const next = [...rows];
                next[index] = { ...rows[index]!, plan: n };
                emit(next);
              }}
              className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right font-mono text-amber-200/90"
            />
          </td>
        )}
        {columns.fact && (
          <td className="px-3 py-2 text-center">
            {actualInput ? <MoneyInput value={row.fact || ""} onValueChange={n=>emit(rows.map((r,i)=>i===index?{...r,fact:n}:r))}
              className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right font-mono"/> : <ReadOnlyMoneyCell value={display.fact} />}
          </td>
        )}
        <td className="px-1 py-2">
          <button
            type="button"
            onClick={() => emit(rows.filter((_, j) => j !== index))}
            disabled={rows.length <= 1}
            className="text-slate-600 hover:text-rose-400 disabled:opacity-30"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </td>
      </tr>
    );
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-300">{title}</h4>
        <div className="flex flex-wrap items-center gap-2">
          <ColumnVisibilityToggle
            options={PLAN_FACT_COLUMN_OPTIONS}
            visible={columns}
            onChange={(id, v) => setColumn(id as "plan" | "fact", v)}
            onReset={resetColumns}
          />
          <span className="text-xs text-slate-500">Шаг:</span>
          <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-0.5">
            {GRANULARITIES.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGranularity(g.id)}
                className={`rounded-md px-2 py-1 font-mono text-[10px] ${
                  granularity === g.id ? "bg-cyan-500/20 text-cyan-300" : "text-slate-500"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={addRow} className="text-xs text-cyan-400">
            + строка
          </button>
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-600">
        {actualInput?"Внеси выплаченную прибыль в столбец факта.":"Редактируется только план. Факт заполняется после окончания месяца."}
      </p>
      <DragScrollArea axis="x" className="mt-2 rounded-xl border border-slate-800">
        <table className="w-full min-w-[480px] text-sm">
          <thead className="bg-slate-900/80">
            <tr>
              <th className="w-8" />
              <th className={TH}>Период</th>
              {columns.plan && <th className={TH}>План (₽)</th>}
              {columns.fact && <th className={TH}>Факт (₽)</th>}
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {yearGroups.map(({ year, items }) => {
              const open = expandedYears.has(year);
              return (
                <Fragment key={`year-${year}`}>
                  <tr className="border-t border-slate-700/80 bg-slate-900/50">
                    <td className="px-1 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => onToggleYear(year)}
                        className="rounded p-0.5 text-cyan-400 hover:bg-cyan-500/10"
                        aria-label={open ? `Свернуть ${year}` : `Развернуть ${year}`}
                      >
                        {open ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                      </button>
                    </td>
                    <td colSpan={visibleColCount} className="px-3 py-2 text-left">
                      <span className="font-mono text-sm font-semibold text-slate-200">{year}</span>
                      <span className="ml-2 text-xs text-slate-500">
                        {items.length} {items.length === 1 ? "период" : "периода"}
                      </span>
                    </td>
                  </tr>
                  {open && items.map(({ row, index }) => renderDataRow(row, index))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </DragScrollArea>
    </div>
  );
}
