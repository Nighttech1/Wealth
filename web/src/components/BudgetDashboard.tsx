import { useMemo } from "react";
import {
  BUDGET_MONTHS,
  getBudgetRowsForYear,
  getBudgetTotalsForMonth,
} from "../data/budget2025";
import { buildCashFlowFromBudget } from "../data/cashFlowExtended";
import { useBudget } from "../context/BudgetContext";
import type { CashFlowBudget } from "../types/budget";
import { getBudgetKpiContext } from "../utils/budgetMonth";
import { recalculateBudgetRollups } from "../utils/budgetRollups";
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

  const kpiRows = useMemo(() => {
    const raw =
      rowsByYear[String(kpiYear)] ??
      getBudgetRowsForYear(kpiYear).map((r) => ({ ...r, months: [...r.months] }));
    return recalculateBudgetRollups(raw);
  }, [rowsByYear, kpiYear]);

  const cashFlowHistory = useMemo(
    () => buildCashFlowFromBudget(rowsByYear, years),
    [rowsByYear, years],
  );

  const summaryData = useMemo(() => {
    const totals = getBudgetTotalsForMonth(kpiYear, kpiMonthIndex, kpiRows);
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
  }, [kpiYear, kpiMonthIndex, kpiRows, cashFlowHistory, upcoming]);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-6 md:px-8 md:py-10">
      <ScenarioOverlayBanner />
      <BudgetSummaryHeader
        data={summaryData}
        history={cashFlowHistory}
        currentMonthLabel={kpiCtx?.fullLabel ?? BUDGET_MONTHS[kpiMonthIndex]}
      />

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
