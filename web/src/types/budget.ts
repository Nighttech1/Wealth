export interface BudgetLineItem {
  id: string;
  name: string;
  actual: number;
  limit: number;
}

export interface CashFlowMonth {
  month: string;
  income: number;
  expense: number;
  netFlow: number;
}

export interface ScheduledTransaction {
  id: string;
  title: string;
  amount: number;
  daysUntil: number;
  type: "income" | "expense";
}

export interface CashFlowBudget {
  currency: string;
  totalIncome: number;
  totalExpense: number;
  netCashFlow: number;
  savingsRatePercent: number;
  incomeItems: BudgetLineItem[];
  personalExpenses: BudgetLineItem[];
  operationalExpenses: BudgetLineItem[];
  monthlyHistory: CashFlowMonth[];
  upcoming: ScheduledTransaction[];
}
