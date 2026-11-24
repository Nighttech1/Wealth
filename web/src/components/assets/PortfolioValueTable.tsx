import { useMemo, useState, Fragment, useRef } from "react";
import { Minus, Plus, TrendingUp, Trash2 } from "lucide-react";
import { CapitalizationModal } from "./CapitalizationModal";
import {
  applyCapitalizationContributionChange,
  isPlanLockedByCapitalization,
  removeRowsFromCapitalizationBinding,
  type CapitalizationBinding,
} from "../../utils/capitalizationPlan";
import { defaultPeriodLabel } from "../../data/mockFinancialGoals";
import { MONTHS_PER } from "../../utils/goalGranularity";
import { nextPeriodLabel, monthPeriodsForGranularityPeriod } from "../../utils/periodSequence";
import type { GoalPeriodGranularity } from "../../data/mockFinancialGoals";
import {
  emptyPortfolioRow,
  type PortfolioValueRow,
} from "../../types/assetPortfolio";
import { useTableColumnVisibility } from "../../hooks/useTableColumnVisibility";
import {
  applyPortfolioContributionEdit,
  applyPortfolioPlanEdit,
  convertPortfolioValueRows,
  ensureAllFullYearsInCanonical,
  ensureMonthPeriodsExist,
  removePortfolioCanonicalPeriod,
  repairCanonicalMonthlyRows,
} from "../../utils/portfolioGranularity";
import {
  enrichPortfolioValueRows,
  isPortfolioRowInputLocked,
} from "../../utils/planFactAutomation";
import { groupRowsByYear } from "../../utils/yearRowGroups";
import { ColumnVisibilityToggle } from "../ui/ColumnVisibilityToggle";
import { DragScrollArea } from "../ui/DragScrollArea";
import { CommitMoneyInput, MoneyInput } from "../ui/MoneyInput";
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
const TD = "px-1 py-0.5 text-center align-middle whitespace-nowrap";
const TD_READONLY = "px-2 py-0.5 text-center align-middle";
const INPUT =
  "w-full min-w-[72px] rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums";

interface PortfolioValueTableProps {
  title: string;
  rows: PortfolioValueRow[];
  granularity: GoalPeriodGranularity;
  canonicalMonthlyRows: PortfolioValueRow[];
  onRowsChange: (rows: PortfolioValueRow[]) => void;
  onCanonicalMonthlyRowsChange: (rows: PortfolioValueRow[]) => void;
  onGranularityChange: (g: GoalPeriodGranularity) => void;
  expandedYears: Set<number>;
  onToggleYear: (year: number) => void;
}

export function PortfolioValueTable({
  title,
  rows,
  granularity,
  canonicalMonthlyRows,
  onRowsChange,
  onCanonicalMonthlyRowsChange,
  onGranularityChange,
  expandedYears,
  onToggleYear,
}: PortfolioValueTableProps) {
  const [capitalizationOpen, setCapitalizationOpen] = useState(false);
  const [capBinding, setCapBinding] = useState<CapitalizationBinding | null>(null);
  /** Блокирует ложный commit при blur/unmount при смене масштаба */
  const granularitySwitchRef = useRef(false);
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
      (columns.growthFact ? 1 : 0) +
      1,
    [columns],
  );

  const emit = (next: PortfolioValueRow[]) => {
    onRowsChange(next);
  };

  const effectiveCanonical = capBinding?.canonicalMonthlyRows ?? canonicalMonthlyRows;

  const emitFromCanonical = (
    canonical: PortfolioValueRow[],
    displayGranularity: GoalPeriodGranularity = granularity,
  ) => {
    onCanonicalMonthlyRowsChange(canonical);
    emit(convertPortfolioValueRows(canonical, "month", displayGranularity));
  };

  const setGranularity = (g: GoalPeriodGranularity) => {
    if (g === granularity) return;
    granularitySwitchRef.current = true;
    onGranularityChange(g);
    let canonical = effectiveCanonical;
    if (g === "month") {
      canonical = ensureAllFullYearsInCanonical(repairCanonicalMonthlyRows(canonical));
      onCanonicalMonthlyRowsChange(canonical);
    }
    emit(convertPortfolioValueRows(canonical, "month", g));
    queueMicrotask(() => {
      granularitySwitchRef.current = false;
    });
  };

  const handleContributionChange = (index: number, n: number) => {
    if (granularitySwitchRef.current) return;
    const period = rows[index]!.period;
    if (capBinding) {
      const updatedCanonical = applyCapitalizationContributionChange(
        capBinding.canonicalMonthlyRows,
        capBinding,
        period,
        granularity,
        n,
      );
      setCapBinding({ ...capBinding, canonicalMonthlyRows: updatedCanonical });
      emitFromCanonical(updatedCanonical);
      return;
    }

    const updatedCanonical = applyPortfolioContributionEdit(
      effectiveCanonical,
      period,
      granularity,
      n,
    );
    emitFromCanonical(updatedCanonical);
  };

  const handleDeleteRow = (index: number) => {
    if (rows.length <= 1) return;
    const period = rows[index]!.period;

    if (capBinding) {
      const { binding, displayRows } = removeRowsFromCapitalizationBinding(
        capBinding,
        period,
        granularity,
      );
      setCapBinding(binding);
      if (binding) {
        onCanonicalMonthlyRowsChange(binding.canonicalMonthlyRows);
      }
      emit(displayRows);
      return;
    }

    const nextCanonical = removePortfolioCanonicalPeriod(effectiveCanonical, period, granularity);
    onCanonicalMonthlyRowsChange(nextCanonical);
    emit(convertPortfolioValueRows(nextCanonical, "month", granularity));
  };

  const addRow = () => {
    const last = rows.at(-1);
    const period = last
      ? nextPeriodLabel(granularity, last.period)
      : defaultPeriodLabel(granularity, 0);

    if (granularity === "month") {
      if (effectiveCanonical.some((r) => r.period === period)) return;
      emitFromCanonical([
        ...effectiveCanonical,
        { ...emptyPortfolioRow("month", effectiveCanonical.length), period },
      ]);
      return;
    }

    const per = MONTHS_PER[granularity];
    const monthPeriods = monthPeriodsForGranularityPeriod(period, granularity, per);
    emitFromCanonical(ensureMonthPeriodsExist(effectiveCanonical, monthPeriods));
  };

  const renderDataRow = (row: PortfolioValueRow, index: number) => {
    const display = enriched[index] ?? enrichPortfolioValueRows([row])[0]!;
    const planCapLocked =
      capBinding !== null &&
      isPlanLockedByCapitalization(row.period, granularity, capBinding);
    const inputLocked = isPortfolioRowInputLocked(
      row.period,
      granularity,
      effectiveCanonical,
    );
    /** Пересчёт по месяцам — только после Enter/blur, не на каждый символ */
    const commitOnBlur = granularity !== "month" || capBinding !== null;

    return (
      <tr key={`${row.period}-${index}`} className="border-t border-slate-800/40">
        <td className="w-8" />
        <td className={`${TD} text-left`}>
          <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap pl-1">
            {row.period}
          </span>
        </td>
        {columns.contributionPlan && (
          <td className={inputLocked ? TD_READONLY : TD}>
            {inputLocked ? (
              <ReadOnlyMoneyCell
                value={rows[index]?.contributionPlan ?? 0}
                className="text-fuchsia-300/70"
                title="Месяц завершён — редактирование недоступно"
              />
            ) : commitOnBlur ? (
              <CommitMoneyInput
                value={rows[index]?.contributionPlan || ""}
                skipCommitRef={granularitySwitchRef}
                onCommit={(n) => handleContributionChange(index, n)}
                className={`${INPUT} text-fuchsia-300/90`}
              />
            ) : (
              <MoneyInput
                value={rows[index]?.contributionPlan || ""}
                onValueChange={(n) => handleContributionChange(index, n)}
                className={`${INPUT} text-fuchsia-300/90`}
              />
            )}
          </td>
        )}
        {columns.contributionFact && (
          <td className={TD_READONLY}>
            {granularity==="month" ? <CommitMoneyInput value={display.contributionFact || ""} skipCommitRef={granularitySwitchRef}
                onCommit={n=>emitFromCanonical(effectiveCanonical.map(r=>r.period===row.period?{...r,contributionFact:n}:r))}
                className={INPUT}/> : <ReadOnlyMoneyCell value={display.contributionFact}/> }
          </td>
        )}
        {columns.plan && (
          <td className={planCapLocked || inputLocked ? TD_READONLY : TD}>
            {planCapLocked || inputLocked ? (
              <ReadOnlyMoneyCell
                value={rows[index]?.plan ?? 0}
                capLocked={planCapLocked}
                className={planCapLocked ? "text-amber-200/90" : "text-amber-200/70"}
                title={
                  planCapLocked
                    ? "Рассчитано по капитализации — меняйте пополнения"
                    : "Месяц завершён — редактирование недоступно"
                }
              />
            ) : commitOnBlur ? (
              <CommitMoneyInput
                value={rows[index]?.plan || ""}
                skipCommitRef={granularitySwitchRef}
                onCommit={(n) => {
                  if (capBinding) return;
                  const period = rows[index]!.period;
                  const updatedCanonical = applyPortfolioPlanEdit(
                    effectiveCanonical,
                    period,
                    granularity,
                    n,
                  );
                  emitFromCanonical(updatedCanonical);
                }}
                className={`${INPUT} text-amber-200/90`}
              />
            ) : (
              <MoneyInput
                value={rows[index]?.plan || ""}
                onValueChange={(n) => {
                  if (capBinding) return;
                  const period = rows[index]!.period;
                  const updatedCanonical = applyPortfolioPlanEdit(
                    effectiveCanonical,
                    period,
                    granularity,
                    n,
                  );
                  emitFromCanonical(updatedCanonical);
                }}
                className={`${INPUT} text-amber-200/90`}
              />
            )}
          </td>
        )}
        {columns.fact && (
          <td className={TD_READONLY}>
            {granularity==="month" ? <CommitMoneyInput value={display.fact || ""} skipCommitRef={granularitySwitchRef}
                onCommit={n=>emitFromCanonical(effectiveCanonical.map(r=>r.period===row.period?{...r,fact:n}:r))}
                className={INPUT}/> : <ReadOnlyMoneyCell value={display.fact}/> }
          </td>
        )}
        {columns.growthPlan && (
          <td className={TD_READONLY}>
            <ReadOnlyMoneyCell value={display.growthPlan} className="text-violet-400/80" />
          </td>
        )}
        {columns.growthFact && (
          <td className={TD_READONLY}>
            <ReadOnlyMoneyCell value={display.growthFact} className="text-violet-400/60" />
          </td>
        )}
        <td className="px-0.5 py-0.5">
          <button
            type="button"
            onClick={() => handleDeleteRow(index)}
            disabled={rows.length <= 1}
            className="text-slate-600 hover:text-rose-400 disabled:opacity-30"
          >
            <Trash2 className="h-3.5 w-3.5" />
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
          <button
            type="button"
            onClick={() => setCapitalizationOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-xs text-cyan-300 hover:bg-cyan-500/20"
          >
            <TrendingUp className="h-3.5 w-3.5" />
            Капитализация
          </button>
          <button type="button" onClick={addRow} className="text-xs text-cyan-400">
            + строка
          </button>
        </div>
      </div>
      <CapitalizationModal
        open={capitalizationOpen}
        onClose={() => setCapitalizationOpen(false)}
        rows={rows}
        granularity={granularity}
        onApply={(next, binding) => {
          setCapBinding(binding);
          onCanonicalMonthlyRowsChange(binding.canonicalMonthlyRows);
          emit(next);
        }}
      />
      <p className="mt-1 text-xs text-slate-600">
        Фактические остатки и пополнения вводятся в месячном масштабе. Прирост равен изменению стоимости за вычетом пополнений.
        {capBinding
          ? " Стоимость по капитализации (голубой контур) считается автоматически — меняйте пополнения."
          : ""}
      </p>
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
              <th className="w-8" />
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
                        onClick={() => onToggleYear(year)}
                        className="rounded p-0.5 text-cyan-400 hover:bg-cyan-500/10"
                        aria-label={open ? `Свернуть ${year}` : `Развернуть ${year}`}
                      >
                        {open ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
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
