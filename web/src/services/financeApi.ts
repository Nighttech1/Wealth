import { FINANCE_API_BASE } from "../config/aiConfig";

function withScenario(url: string, scenarioId: string | null): string {
  if (!scenarioId) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}scenario_id=${encodeURIComponent(scenarioId)}`;
}

async function getJson<T>(path: string, scenarioId: string | null = null): Promise<T> {
  const res = await fetch(withScenario(`${FINANCE_API_BASE}${path}`, scenarioId));
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

export interface AssetsSummaryApi {
  total_assets: number;
  total_value: number;
  currency: string;
  scenario_applied?: boolean;
}

export interface BudgetApi {
  income_30d: number;
  expense_30d: number;
  balance_30d: number;
  currency: string;
  scenario_applied?: boolean;
  cashflow_forecast?: Array<{
    period: string;
    income: number;
    expense: number;
    is_fact: boolean;
  }>;
}

export interface InvestmentsApi {
  total_value: number;
  count: number;
  currency: string;
  scenario_applied?: boolean;
}

export interface DashboardApi {
  net_worth_estimate: number;
  income_30d: number;
  expense_30d: number;
  scenario_applied?: boolean;
}

export const financeApi = {
  health: () => getJson<{ status: string }>("/health"),
  assetsSummary: (scenarioId: string | null) =>
    getJson<AssetsSummaryApi>("/api/v1/assets/summary", scenarioId),
  portfolio: (scenarioId: string | null) =>
    getJson<{ net_worth: number; currency: string }>("/api/v1/assets/portfolio", scenarioId),
  budget: (scenarioId: string | null) => getJson<BudgetApi>("/api/v1/budget", scenarioId),
  investments: (scenarioId: string | null) =>
    getJson<InvestmentsApi>("/api/v1/investments", scenarioId),
  dashboard: (scenarioId: string | null) =>
    getJson<DashboardApi>("/api/v1/dashboard", scenarioId),
};
