import { FINANCE_API_BASE } from "../config/aiConfig";

export interface BudgetCategoryOption {
  id: string;
  title: string;
  flow: "income" | "expense";
}

export interface BankCategoryMappingItem {
  id: string;
  raw_bank_category: string;
  internal_budget_line_id: string | null;
  source_flow: "income" | "expense" | null;
  internal_budget_line_title: string | null;
  internal_budget_flow: "income" | "expense" | null;
}

export interface BankCategoryMappingsDto {
  bank_key: string;
  bank_label: string;
  mappings: BankCategoryMappingItem[];
  budget_categories: BudgetCategoryOption[];
}

export const SUPPORTED_BANKS: Record<string, string> = {
  vtb: "ВТБ Онлайн",
  tbank: "Т-Банк",
};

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

export const categoryMappingsApi = {
  list: (bank: string) =>
    jsonFetch<BankCategoryMappingsDto>(
      `/api/v1/settings/category-mappings?bank=${encodeURIComponent(bank)}`
    ),

  save: (bank: string, changes: Record<string, string | null>) =>
    jsonFetch<{ saved: number }>("/api/v1/settings/category-mappings", {
      method: "PUT",
      body: JSON.stringify({ bank_key: bank, changes }),
    }),
};
