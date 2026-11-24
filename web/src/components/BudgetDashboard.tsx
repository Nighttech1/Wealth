import { useMemo } from "react";
import { BUDGET_MONTHS } from "../data/budget2025";
import { buildCashFlowFromBudget } from "../data/cashFlowExtended";
import { useBudget } from "../context/BudgetContext";
import type { CashFlowBudget } from "../types/budget";
import { getBudgetKpiContext } from "../utils/budgetMonth";
import { budgetMonthKey, useOperationFact } from "./budget/useOperationFact";
import { formatRub } from "../utils/format";
import { Budget2025Table } from "./budget/Budget2025Table";
import { BudgetSummaryHeader } from "./budget/BudgetSummaryHeader";
import { CashFlowChart } from "./budget/CashFlowChart";
import { UpcomingTransactions } from "./budget/UpcomingTransactions";
import { ScenarioOverlayBanner } from "./scenarios/ScenarioOverlayBanner";

function emptyCashFlowBudget(): CashFlowBudget {
  return {
    currency: "RUB",
    totalIncome: 0,
    totalExpense: 0,
    netCashFlow: 0,
    savingsRatePercent: 0,
    incomeItems: [],
    personalExpenses: [],
    operationalExpenses: [],
    monthlyHistory: [],
    upcoming: [],
  };
}

export function BudgetDashboard() {
  const {
    years,
    rowsByYear,
    selectedYear,
    selectedMonthIndex,
    upcoming,
    updateUpcoming,
    removeUpcoming,
  } = useBudget();

  const kpiCtx = getBudgetKpiContext();
  const kpiYear = kpiCtx?.fiscalYear ?? selectedYear;
  const kpiMonthIndex = kpiCtx?.monthIndex ?? selectedMonthIndex;

  const month=budgetMonthKey(kpiYear,kpiMonthIndex);
  const fact=useOperationFact(month);
  const [calendarYear,calendarMonth]=month.split("-").map(Number);
  const until=new Date(Date.UTC(calendarYear!,calendarMonth!,0)).toISOString().slice(0,10);
  function historyUrl(category:string|null,incoming:boolean) {
    return "/transactions?"+new URLSearchParams({since:month+"-01",until,category:category??"uncategorized",direction:incoming?"in":"out"});
  }

  const cashFlowHistory = useMemo(
    () => buildCashFlowFromBudget(rowsByYear, years),
    [rowsByYear, years],
  );

  const summaryData = useMemo(() => {
    const totals = {income:fact.income,expense:fact.expense,net:fact.income-fact.expense};
    const savingsRatePercent =
      totals.income > 0 ? Math.round((totals.net / totals.income) * 1000) / 10 : 0;
    return {
      ...emptyCashFlowBudget(),
      totalIncome: totals.income,
      totalExpense: totals.expense,
      netCashFlow: totals.net,
      savingsRatePercent,
      monthlyHistory: cashFlowHistory,
      upcoming,
    };
  }, [fact.income, fact.expense, cashFlowHistory, upcoming]);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-6 md:px-8 md:py-10">
      <ScenarioOverlayBanner />
      {fact.error && <p role="alert">{fact.error}</p>}
      {fact.rows && <BudgetSummaryHeader
        data={summaryData}
        history={cashFlowHistory}
        currentMonthLabel={kpiCtx?.fullLabel ?? BUDGET_MONTHS[kpiMonthIndex]}
      />}
      <section aria-label="Факт из операций" className="glass-card p-5">
        <h2 className="text-xl font-semibold">Факт из операций · {kpiCtx?.fullLabel}</h2>
        <p className="py-2 text-sm text-slate-400">Банковские SMS за месяц. Переводы между своими счетами исключены. Ручные записи и выписки ведутся отдельно.</p>
        {!fact.rows && !fact.error && <p>Загрузка операций…</p>}
        {fact.rows?.length===0 && <p>За месяц операций пока нет.</p>}
        {fact.rows?.map(r=><div key={(r.category??"unknown")+r.incoming} className="flex justify-between gap-3 border-t border-slate-800 py-2">
          <a className="text-cyan-200 underline decoration-cyan-800 underline-offset-4" href={historyUrl(r.category,r.incoming)}>{r.name} · {r.count}</a><b className={r.incoming?"text-emerald-300":"text-slate-200"}>{r.incoming?"+":"−"}{formatRub(r.kopecks/100)}</b></div>)}
        <a href="/transactions" className="inline-block pt-3 text-cyan-300 underline">Открыть историю операций</a>
      </section>
      <Budget2025Table />

      <div className="grid items-stretch gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <CashFlowChart />
        </div>
        <div className="lg:col-span-4">
          <UpcomingTransactions
            items={upcoming}
            onChange={updateUpcoming}
            onRemove={removeUpcoming}
          />
        </div>
      </div>
    </div>
  );
}
