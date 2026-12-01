import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Balance } from "../components/assets/BankBalances";
import type { FactRow } from "../components/budget/useOperationFact";
import { budgetMonthKey } from "../utils/budgetMonth";
import { watchFinanceChanges } from "../services/budgetCatalog";
import { useBudget } from "./BudgetContext";

type Accounts = { items: Balance[]; confirmed_categories?: string[] };
type History = { months: Record<string, FactRow[]> };
const AccountsContext = createContext<{
  items: Balance[]; confirmed: string[]; status: string; refresh: () => void;
} | null>(null);
const HistoryContext = createContext<{ months?: History["months"]; error: string } | null>(null);

// Keep one confirmed response in the mounted app. A navigation does not discard it,
// while reload/login starts with a new provider and no stored financial data.
function useDashboardRead<T>(url: string, interval: number, errorMessage: string, listen: (refresh: () => void) => () => void) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const current = useRef<AbortController>();
  const refresh = useCallback(async () => {
    current.current?.abort();
    const request = new AbortController();
    current.current = request;
    try {
      const response = await fetch(url, { cache: "no-store", signal: request.signal });
      if (request.signal.aborted) return;
      if (response.status === 401 || response.status === 403) setData(undefined);
      if (!response.ok) throw Error();
      const value: T = await response.json();
      if (!request.signal.aborted) {
        setData(value);
        setError("");
      }
    } catch {
      if (!request.signal.aborted) setError(errorMessage);
    }
  }, [url, errorMessage]);
  useEffect(() => {
    void refresh();
    const stop = listen(refresh);
    const timer = window.setInterval(refresh, interval);
    return () => {
      current.current?.abort();
      window.clearInterval(timer);
      stop();
    };
  }, [refresh, listen, interval]);
  return { data, error, refresh };
}

function watchBalances(refresh: () => void) {
  window.addEventListener("wealth-synchronization", refresh);
  window.addEventListener("focus", refresh);
  return () => {
    window.removeEventListener("wealth-synchronization", refresh);
    window.removeEventListener("focus", refresh);
  };
}

export function DashboardDataProvider({ children }: { children: ReactNode }) {
  const { selectedYear, selectedMonthIndex } = useBudget();
  const month = budgetMonthKey(selectedYear, selectedMonthIndex);
  const accounts = useDashboardRead<Accounts>("/api/v1/director/tinvest/balances", 60000,
    "Не удалось обновить остатки счетов.", watchBalances);
  const history = useDashboardRead<History>("/api/v1/director/sms/budget-fact?month=" + month + "&history=true", 45000,
    "Не удалось обновить факт из операций.", watchFinanceChanges);
  const balances = useMemo(() => ({
    items: accounts.data?.items ?? [], confirmed: accounts.data?.confirmed_categories ?? [],
    status: accounts.error || (accounts.data ? "" : "Загрузка счетов…"), refresh: accounts.refresh,
  }), [accounts.data, accounts.error, accounts.refresh]);
  const facts = useMemo(() => ({ months: history.data?.months, error: history.error }), [history.data, history.error]);
  return <AccountsContext.Provider value={balances}><HistoryContext.Provider value={facts}>
    {children}
  </HistoryContext.Provider></AccountsContext.Provider>;
}

export function useBalances() {
  const value = useContext(AccountsContext);
  if (!value) throw Error("DashboardDataProvider is missing");
  return value;
}

export function useOperationHistory() {
  const value = useContext(HistoryContext);
  if (!value) throw Error("DashboardDataProvider is missing");
  return value;
}
