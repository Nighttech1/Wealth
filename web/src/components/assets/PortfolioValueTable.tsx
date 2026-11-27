import { useValuation } from "../../context/ValuationContext";
import { Fragment, useMemo, useState } from "react";
import type { GoalPeriodGranularity } from "../../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../../types/assetPortfolio";
import { useTableColumnVisibility } from "../../hooks/useTableColumnVisibility";
import { convertPortfolioValueRows } from "../../utils/portfolioGranularity";
import { enrichPortfolioValueRows } from "../../utils/planFactAutomation";
import { groupRowsByYear } from "../../utils/yearRowGroups";
import { ColumnVisibilityToggle } from "../ui/ColumnVisibilityToggle";
import { DragScrollArea } from "../ui/DragScrollArea";
import { ReadOnlyMoneyCell } from "../ui/ReadOnlyMoneyCell";

const GRANULARITIES: { id: GoalPeriodGranularity; label: string }[] = [
  { id: "month", label: "Месяц" },
  { id: "quarter", label: "Квартал" },
  { id: "half_year", label: "Полгода" },
  { id: "year", label: "Год" },
];

type PortfolioColumnId =
  | "contributionPlan"
  | "contributionFact"
  | "plan"
  | "fact"
  | "growthPlan"
  | "growthFact";

const COLUMN_DEFAULTS: Record<PortfolioColumnId, boolean> = {
  contributionPlan: true,
  contributionFact: true,
  plan: true,
  fact: true,
  growthPlan: true,
  growthFact: true,
};

const COLUMN_OPTIONS = [
  { id: "contributionPlan", label: "Пополнения план" },
  { id: "contributionFact", label: "Пополнения факт" },
  { id: "plan", label: "Стоимость актива план" },
  { id: "fact", label: "Стоимость актива факт" },
  { id: "growthPlan", label: "Прирост план" },
  { id: "growthFact", label: "Прирост факт" },
];

const TH = "px-2 py-1 text-center text-[10px] font-medium text-slate-500 whitespace-nowrap";
interface PortfolioValueTableProps {
  title: string;
  rows: PortfolioValueRow[];
  granularity: GoalPeriodGranularity;
  canonicalMonthlyRows: PortfolioValueRow[];
  expandedYears: Set<number>;
  onToggleYear: (year: number) => void;
}

export function PortfolioValueTable({
  title, rows: initialRows, granularity: initialStep, canonicalMonthlyRows, expandedYears, onToggleYear,
}: PortfolioValueTableProps) {
  const { plain, currency } = useValuation();
  const [step, setGranularity] = useState<GoalPeriodGranularity | null>(null);
  const granularity = step ?? initialStep;
  const rows = useMemo(() => {
    if (!step || step === initialStep) return initialRows;
    return canonicalMonthlyRows.length ? convertPortfolioValueRows(canonicalMonthlyRows, "month", step) : [];
  }, [step, initialStep, initialRows, canonicalMonthlyRows]);
  const [columns, setColumn, resetColumns] = useTableColumnVisibility(
    "finance-portfolio-value-columns",
    COLUMN_DEFAULTS,
  );

  const yearGroups = useMemo(() => groupRowsByYear(rows), [rows]);
  const enriched = useMemo(() => enrichPortfolioValueRows(rows), [rows]);

  const visibleColCount = useMemo(
    () =>
      1 +
      (columns.contributionPlan ? 1 : 0) +
      (columns.contributionFact ? 1 : 0) +
      (columns.plan ? 1 : 0) +
      (columns.fact ? 1 : 0) +
      (columns.growthPlan ? 1 : 0) +
      (columns.growthFact ? 1 : 0),
    [columns],
  );

  const renderDataRow = (row: PortfolioValueRow, index: number) => (
    <tr key={row.period + index} className="wealth-child border-t border-slate-800/40">
      <td /><th scope="row" className={TH}>{row.period}</th>
      {COLUMN_OPTIONS.filter(c => columns[c.id as PortfolioColumnId]).map(c => (
        <td key={c.id} className={TH}><ReadOnlyMoneyCell formatValue={plain} value={enriched[index]![c.id as PortfolioColumnId]}/></td>
      ))}
    </tr>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-300">{title} · {currency}</h4>
        <div className="flex flex-wrap items-center gap-2">
          <ColumnVisibilityToggle
            options={COLUMN_OPTIONS}
            visible={columns}
            onChange={(id, v) => setColumn(id as PortfolioColumnId, v)}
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
        <table className="w-max min-w-full text-xs table-auto">
          <thead className="bg-slate-900/80">
            <tr>
              <th className="w-8" />
              <th className={`${TH} text-left`}>Период</th>
              {columns.contributionPlan && <th className={TH}>Пополнения план</th>}
              {columns.contributionFact && <th className={TH}>Пополнения факт</th>}
              {columns.plan && <th className={TH}>Стоимость актива план</th>}
              {columns.fact && <th className={TH}>Стоимость актива факт</th>}
              {columns.growthPlan && <th className={TH}>Прирост план</th>}
              {columns.growthFact && <th className={TH}>Прирост факт</th>}
            </tr>
          </thead>
          <tbody>
            {yearGroups.map(({ year, items }) => {
              const open = expandedYears.has(year);
              return (
                <Fragment key={`year-${year}`}>
                  <tr className="border-t border-slate-700/80 bg-slate-900/50">
                    <td className="px-1 py-1 text-center align-middle">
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
                    <td colSpan={visibleColCount} className="px-2 py-1.5 text-left">
                      <span className="font-mono text-xs font-semibold text-slate-200">{year}</span>
                      <span className="ml-2 text-[10px] text-slate-500">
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
