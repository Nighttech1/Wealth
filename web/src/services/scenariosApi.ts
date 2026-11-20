import { FINANCE_API_BASE } from "../config/aiConfig";

export interface ScenarioRule {
  target: string;
  multiplier?: number;
  add?: number;
  start_date?: string | null;
  label?: string;
}

export interface ScenarioDto {
  id: string;
  name: string;
  description?: string | null;
  rules_payload: ScenarioRule[];
  is_active: boolean;
  created_at: string;
}

export interface HorizonKpi {
  years: number;
  capital: number;
  roi_percent: number;
  net_flow_monthly: number;
}

export interface ScenarioCompareRow {
  scenario_id: string | null;
  name: string;
  is_baseline: boolean;
  horizons: HorizonKpi[];
}

export interface ScenarioCompareDto {
  baseline_net_worth: number;
  currency: string;
  rows: ScenarioCompareRow[];
}

async function jsonFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${FINANCE_API_BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text.slice(0, 240)}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const scenariosApi = {
  list: () => jsonFetch<ScenarioDto[]>("/api/v1/scenarios"),
  parse: (text: string) =>
    jsonFetch<{ rules_payload: ScenarioRule[]; source: string }>("/api/v1/scenarios/parse", {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  create: (body: { name: string; description?: string; rules_payload: ScenarioRule[] }) =>
    jsonFetch<ScenarioDto>("/api/v1/scenarios", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  summary: (id: string) =>
    jsonFetch<{ bullets: string[]; delta: Record<string, number> }>(
      `/api/v1/scenarios/${id}/summary`,
      { method: "POST" },
    ),
  compare: (ids: string[]) => {
    const q = ids.length ? `?ids=${ids.map(encodeURIComponent).join(",")}` : "";
    return jsonFetch<ScenarioCompareDto>(`/api/v1/scenarios/compare${q}`);
  },
  remove: (id: string) =>
    jsonFetch<void>(`/api/v1/scenarios/${id}`, { method: "DELETE" }),
};
