import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, PiggyBank, TrendingUp, Wallet } from "lucide-react";
import type { CashFlowBudget, CashFlowMonth } from "../../types/budget";
import { usePointChange, useSumChange } from "../../hooks/useMetricChange";
import { formatBudgetRub } from "../../utils/format";
import { PercentChange } from "../PercentChange";

interface BudgetSummaryHeaderProps {
  data: CashFlowBudget;
  history?: CashFlowMonth[];
  ready?: boolean;
  currentMonthLabel?: string;
}

export function BudgetSummaryHeader({ data, history = [], currentMonthLabel, ready = true }: BudgetSummaryHeaderProps) {
  const positive = data.netCashFlow >= 0;
  const incomeSeries = history.map((p) => p.income);
  const expenseSeries = history.map((p) => p.expense);
  const netFlowSeries = history.map((p) => p.netFlow);
  const savingsRateSeries = history.map((p) =>
    p.income > 0 ? (p.netFlow / p.income) * 100 : 0,
  );
  const incomeChange = useSumChange(incomeSeries);
  const expenseChange = useSumChange(expenseSeries);
  const netChange = useSumChange(netFlowSeries);
  const savingsChange = usePointChange(savingsRateSeries);

  return (
    <header className="glass-card relative overflow-hidden p-4 shadow-glow sm:p-6 md:p-8">
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-cyan-500/8 via-transparent to-emerald-500/5"
        aria-hidden
      />
      <div className="relative">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-slate-500">
          Cash Flow &amp; Budget Engine
        </p>
        <div className="mt-2 flex items-start gap-3">
          <Wallet className="h-8 w-8 shrink-0 text-cyan-400" aria-hidden />
          <div>
            <h1 className="text-3xl font-bold text-white md:text-4xl">
              БЮДЖЕТ И ПОТОКИ
            </h1>
            <p className="mt-1 text-slate-400">
              Личные и операционные денежные потоки ·{" "}
              {currentMonthLabel ?? "текущий месяц"}
            </p>
          </div>
        </div>

        <div className="wealth-budget-kpis mt-5 grid grid-cols-2 gap-2 sm:mt-8 sm:gap-4 xl:grid-cols-4">
          <KpiCard
            label="Общий доход"
            value={ready ? formatBudgetRub(data.totalIncome) : "—"}
            change={incomeChange}
            icon={<ArrowUpRight className="h-4 w-4 text-emerald-400" />}
            accent="border-emerald-500/25 bg-emerald-500/5"
            valueClass="text-emerald-400"
          />
          <KpiCard
            label="Общие расходы"
            value={ready ? formatBudgetRub(data.totalExpense) : "—"}
            change={expenseChange}
            invertColors
            icon={<ArrowDownRight className="h-4 w-4 text-rose-400" />}
            accent="border-rose-500/25 bg-rose-500/5"
            valueClass="text-rose-400"
          />
          <KpiCard
            label="Чистый поток (дельта)"
            value={ready ? formatBudgetRub(data.netCashFlow) : "—"}
            change={netChange}
            icon={
              positive ? (
                <TrendingUp className="h-4 w-4 text-cyan-400" />
              ) : (
                <ArrowDownRight className="h-4 w-4 text-rose-400" />
              )
            }
            accent={
              positive
                ? "border-cyan-500/40 bg-cyan-500/10 shadow-glow-sm"
                : "border-rose-500/40 bg-rose-500/10"
            }
            valueClass={positive ? "text-cyan-400" : "text-rose-400"}
          />
          <KpiCard
            label="Норма сбережений"
            value={ready ? `${data.savingsRatePercent}%` : "—"}
            change={savingsChange}
            icon={<PiggyBank className="h-4 w-4 text-cyan-400" />}
            accent="border-cyan-500/25 bg-cyan-500/10"
            valueClass="text-cyan-400"
            footer={
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400"
                  style={{ width: `${Math.min(data.savingsRatePercent, 100)}%` }}
                />
              </div>
            }
          />
        </div>
      </div>
    </header>
  );
}

function KpiCard({
  label,
  value,
  change,
  icon,
  accent,
  valueClass,
  invertColors,
  footer,
}: {
  label: string;
  value: string;
  change: number | null;
  icon: ReactNode;
  accent: string;
  valueClass: string;
  invertColors?: boolean;
  footer?: ReactNode;
}) {
  const displayChange =
    invertColors && change !== null ? -change : change;

  return (
    <div className={`min-w-0 rounded-xl border p-2.5 sm:rounded-2xl sm:p-4 transition hover:scale-[1.01] ${accent}`}>
      <div className="flex flex-wrap items-start justify-between gap-1 sm:gap-2">
        <p className="text-xs text-slate-500">{label}</p>
        <PercentChange value={displayChange} />
      </div>
      <p className={`mt-2 flex items-center gap-2 font-mono text-sm sm:text-xl md:text-2xl ${valueClass}`}>
        {icon}
        {value}
      </p>
      {footer}
    </div>
  );
}
