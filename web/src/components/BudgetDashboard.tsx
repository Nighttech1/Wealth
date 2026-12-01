import { usePortfolio } from "../context/PortfolioContext";
import { useDirectorValues } from "../services/directorValues";
import { resolveBalances, useBalances } from "./assets/BankBalances";
import { portfolioBook } from "./assets/portfolioBook";
import { portfolioBudgetLines, withPortfolioLines } from "./budget/portfolioBudget";
import { orderedBudgetRows } from "../utils/budgetRowOrder";
import { budgetActualRows } from "./budget/bankFactLines";
import { useMemo } from "react";
import { BUDGET_MONTHS } from "../data/budget2025";
import { buildCashFlowFromBudget } from "../data/cashFlowExtended";
import { useBudget } from "../context/BudgetContext";
import type { CashFlowBudget } from "../types/budget";
import { budgetMonthKey, useOperationFact } from "./budget/useOperationFact";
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
    rowsByYear, orderByYear,
    selectedYear,
    selectedMonthIndex,
    upcoming,
    updateUpcoming,
    removeUpcoming,
  } = useBudget();

  const month = budgetMonthKey(selectedYear, selectedMonthIndex);
  const label = BUDGET_MONTHS[selectedMonthIndex] + " " + month.slice(0, 4) + " г.";
  const bankFact = useOperationFact(month);
  const balances = useBalances();
  const {portfolio, assetDetailsRevision} = usePortfolio();
  const director = useDirectorValues();
  const currentMonth = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Moscow",year:"numeric",month:"2-digit"}).format(new Date());
  const book = useMemo(() => {
    const {valued, linked, separate, pending} = resolveBalances(balances.items,portfolio.categories,balances.confirmed);
    return portfolioBook(valued.filter(c => !pending.some(p => p.id === c.id) || c.items.length),linked,separate);
  },[balances.items,balances.confirmed,portfolio.categories]);
  const yearsWithPortfolios = useMemo(() => Object.fromEntries(years.map(year => {
    const lines = portfolioBudgetLines(book, year, currentMonth);
    return [year, orderedBudgetRows(withPortfolioLines(rowsByYear[String(year)] ?? [], lines), orderByYear?.[year])];
  })), [years,rowsByYear,orderByYear,book,currentMonth,assetDetailsRevision,director]);
  const rows = yearsWithPortfolios[selectedYear] ?? [];
  const actualYears = useMemo(() => Object.fromEntries(years.map(year => [year,
    budgetActualRows(yearsWithPortfolios[year], BUDGET_MONTHS.map((_,i)=>budgetMonthKey(year,i)), bankFact.months,currentMonth)
  ])), [years,yearsWithPortfolios,bankFact.months,currentMonth]);
  const fact = bankFact;
  const cashFlowHistory = useMemo(() => {
    const historyYears = Object.fromEntries(years.filter(year=>year<=selectedYear).map(year=>{
      const rows = actualYears[year];
      return [year,year===selectedYear ? rows.map(row=>({...row,months:row.months.map((v,i)=>i<=selectedMonthIndex?v:null)})) : rows];
    }));
    return buildCashFlowFromBudget(historyYears, years);
  }, [actualYears,years,selectedYear,selectedMonthIndex]);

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
      <BudgetSummaryHeader ready={!!fact.rows}
        data={summaryData}
        history={cashFlowHistory}
        currentMonthLabel={label}
      />
      {balances.status && <p role="status" className="text-sm text-slate-400">{balances.status}</p>}
      <Budget2025Table rows={rows} actualRows={actualYears[selectedYear]} fact={fact} />

      <div className="grid items-stretch gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <CashFlowChart history={cashFlowHistory} />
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
