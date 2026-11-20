import { FINANCE_API_BASE } from "../config/aiConfig";

export interface ParsingRequestSummary {
  total: number;
  new_count: number;
  duplicate_count: number;
  skipped_count: number;
}

export interface ParsingRequestListItem {
  id: string;
  source: string;
  title: string;
  status: "pending" | "approved" | "rejected";
  summary: ParsingRequestSummary;
  created_at: string;
  decided_at: string | null;
}

export interface BudgetCellChange {
  budget_line_id: string;
  budget_line_label: string;
  fiscal_year: number;
  month_index: number;
  month_name: string;
  delta: number;
  item_count: number;
}

export interface ParsingRequestItem {
  id: string;
  external_id: string | null;
  occurred_at: string;
  amount: number;
  currency: string;
  raw_category: string | null;
  mapped_category: string | null;
  mapped_budget_line_id: string | null;
  budget_fiscal_year: number | null;
  budget_month_index: number | null;
  budget_month_name: string | null;
  merchant: string | null;
  description: string | null;
  item_status: "new" | "duplicate" | "skipped";
}

export interface ParsingRequestDetail {
  id: string;
  source: string;
  title: string;
  status: "pending" | "approved" | "rejected";
  summary: ParsingRequestSummary;
  created_at: string;
  decided_at: string | null;
  items: ParsingRequestItem[];
  cell_changes: BudgetCellChange[];
}

export interface ParserStatus {
  enabled: boolean;
}

async function jsonFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${FINANCE_API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

export const parsingApi = {
  getParserStatus: () => jsonFetch<ParserStatus>("/api/v1/parsing/parser-status"),

  setParserStatus: (enabled: boolean) =>
    jsonFetch<ParserStatus>("/api/v1/parsing/parser-status", {
      method: "PUT",
      body: JSON.stringify({ enabled }),
    }),

  list: () => jsonFetch<{ requests: ParsingRequestListItem[] }>("/api/v1/parsing/requests"),

  get: (id: string) => jsonFetch<ParsingRequestDetail>(`/api/v1/parsing/requests/${id}`),

  approve: (id: string) =>
    jsonFetch<{ request: ParsingRequestDetail; cell_changes: BudgetCellChange[] }>(
      `/api/v1/parsing/requests/${id}/approve`,
      { method: "POST" }
    ),

  reject: (id: string) =>
    jsonFetch<ParsingRequestDetail>(`/api/v1/parsing/requests/${id}/reject`, {
      method: "POST",
    }),
};
