import { useValuation } from "../../context/ValuationContext";
import { Fragment, useMemo, useState } from "react";
import type { GoalHistoryRow, GoalPeriodGranularity } from "../../data/mockFinancialGoals";
import { goalCalendarRows } from "../../utils/goalCalendarRows";
import { groupRowsByYear } from "../../utils/yearRowGroups";
import { useTableColumnVisibility } from "../../hooks/useTableColumnVisibility";
import { ColumnVisibilityToggle } from "../ui/ColumnVisibilityToggle";
import { DragScrollArea } from "../ui/DragScrollArea";
import { ReadOnlyMoneyCell } from "../ui/ReadOnlyMoneyCell";

const PLAN_FACT_COLUMN_DEFAULTS = { plan: true, fact: true };
const PLAN_FACT_COLUMN_OPTIONS = [
  { id: "plan", label: "План" },
  { id: "fact", label: "Факт" },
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
  lockPeriod?: boolean;
  actualInput?: boolean;
  expandedYears: Set<number>;
  onToggleYear: (year: number) => void;
}

export function PlanFactTable({
  title, rows: sourceRows, granularity: sourceStep, expandedYears, onToggleYear,
}: PlanFactTableProps) {
  const { plain, currency } = useValuation();
  const [step, setGranularity] = useState<GoalPeriodGranularity | null>(null);
  const granularity = step ?? sourceStep;
  const rows = useMemo(() => goalCalendarRows(sourceRows, granularity), [sourceRows, granularity]);
  const [columns, setColumn, resetColumns] = useTableColumnVisibility(
    "finance-plan-fact-columns",
    PLAN_FACT_COLUMN_DEFAULTS,
  );

  const yearGroups = useMemo(() => groupRowsByYear(rows), [rows]);

  const visibleColCount = useMemo(
    () => 1 + (columns.plan ? 1 : 0) + (columns.fact ? 1 : 0),
    [columns],
  );

  const renderDataRow = (row: GoalHistoryRow, index: number) => (
    <tr key={row.period + index} className="wealth-child border-t border-slate-800/40">
      <td /><th scope="row" className={TH}>{row.period}</th>
      {columns.plan && <td className={TH}><ReadOnlyMoneyCell formatValue={plain} value={row.plan}/></td>}
      {columns.fact && <td className={TH}><ReadOnlyMoneyCell formatValue={plain} value={row.fact}/></td>}
    </tr>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-300">{title} · {currency}</h4>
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

        </div>
      </div>

      <DragScrollArea axis="x" className="mt-2 rounded-xl border border-slate-800">
        <table className="w-full min-w-[480px] text-sm">
          <thead className="bg-slate-900/80">
            <tr>
              <th className="w-8" />
              <th className={TH}>Период</th>
              {columns.plan && <th className={TH}>План</th>}
              {columns.fact && <th className={TH}>Факт</th>}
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
                        aria-expanded={open}
                        onClick={() => onToggleYear(year)}
                        className="rounded p-0.5 text-cyan-400 hover:bg-cyan-500/10"
                        aria-label={open ? `Свернуть ${year}` : `Развернуть ${year}`}
                      >
                        <span className="wealth-chevron" aria-hidden />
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
