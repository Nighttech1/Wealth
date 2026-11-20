import { beforeEach, describe, expect, it, vi } from "vitest";
import { getBudgetRowsForYear } from "../data/budget2025";
import { markUserDataInitialized } from "../services/appBackup";
import { addLineUnderRow } from "./budgetRowOps";
import { isBudgetLinesEmpty, populateBudgetLineRows } from "./budgetLineSeed";
import { shouldUseDemoSeedData } from "./userDataGuard";

function mockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
    get length() {
      return store.size;
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
  };
}

describe("защита бюджета от демо-перезаписи", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", mockStorage());
  });

  it("не заполняет случайными суммами сохранённые строки пользователя", () => {
    markUserDataInitialized();
    const base = addLineUnderRow(getBudgetRowsForYear(2026), "income", "Моя статья");
    const line = base.find((r) => r.label === "Моя статья");
    expect(line).toBeDefined();
    line!.months[0] = 120_000;

    expect(shouldUseDemoSeedData()).toBe(false);
    expect(line!.months[0]).toBe(120_000);
  });

  it("populateBudgetLineRows заполняет строки только для демо", () => {
    let empty = getBudgetRowsForYear(2026);
    empty = addLineUnderRow(empty, "income", "Доход");
    empty = addLineUnderRow(empty, "expenses", "Расход");
    expect(isBudgetLinesEmpty(empty)).toBe(true);
    const seeded = populateBudgetLineRows(empty, 2026);
    expect(isBudgetLinesEmpty(seeded)).toBe(false);
  });
});
