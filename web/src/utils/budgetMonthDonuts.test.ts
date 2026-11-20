import { beforeEach, describe, expect, it, vi } from "vitest";
import { budget2025Rows } from "../data/budget2025";
import {
  buildBudgetMonthDonutData,
  buildBudgetMonthDonutDataForContext,
} from "./budgetMonthDonuts";
import { savePlanSnapshots, shouldShowFactDonut } from "./budgetPlanSnapshots";

function mockLocalStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  });
}

describe("budgetMonthDonuts", () => {
  beforeEach(() => {
    mockLocalStorage();
  });

  it("для текущего месяца план берётся из снимка, факт — из таблицы", () => {
    const rows = budget2025Rows.map((r) => ({ ...r, months: [...r.months] }));
    const food = rows.find((r) => r.id === "food")!;
    food.months[3] = 40_000;

    savePlanSnapshots({ "2026:3": captureFrozenPlan(rows, 3, 30_000) });

    const data = buildBudgetMonthDonutData(
      2026,
      3,
      rows,
      2026,
      3,
      "Июнь",
    );

    expect(data.phase).toBe("current");
    const foodSlice = data.expense.slices.find((s) => s.name.includes("Продукт"));
    expect(foodSlice?.plan).toBeGreaterThan(0);
    expect(foodSlice?.fact).toBeGreaterThanOrEqual(foodSlice?.plan ?? 0);
  });

  it("для прошлого месяца факт совпадает с колонкой таблицы", () => {
    const rows = budget2025Rows.map((r) => ({ ...r, months: [...r.months] }));
    const income = rows.find((r) => r.id === "income")!;
    income.months[2] = 150_000;

    const data = buildBudgetMonthDonutData(
      2026,
      2,
      rows,
      2026,
      3,
      "Май",
    );

    expect(data.phase).toBe("past");
    expect(data.income.factTotal).toBe(150_000);
  });

  it("buildBudgetMonthDonutDataForContext работает без ошибок", () => {
    const data = buildBudgetMonthDonutDataForContext(2026, 4, budget2025Rows);
    expect(data.income.planTotal).toBeGreaterThanOrEqual(0);
    expect(data.expense.factTotal).toBeGreaterThanOrEqual(0);
  });

  it("для будущего и текущего месяца факт-донат не показывается", () => {
    const rows = budget2025Rows.map((r) => ({ ...r, months: [...r.months] }));
    const food = rows.find((r) => r.id === "food")!;
    food.months[4] = 35_000;

    const future = buildBudgetMonthDonutData(2026, 4, rows, 2026, 3, "Июль");
    const current = buildBudgetMonthDonutData(2026, 3, rows, 2026, 3, "Июнь");

    expect(future.phase).toBe("future");
    expect(current.phase).toBe("current");
    expect(shouldShowFactDonut(future.phase)).toBe(false);
    expect(shouldShowFactDonut(current.phase)).toBe(false);
    expect(shouldShowFactDonut("past")).toBe(true);
  });
});

function captureFrozenPlan(
  rows: typeof budget2025Rows,
  monthIndex: number,
  foodValue: number,
): Record<string, number | null> {
  const snap: Record<string, number | null> = {};
  for (const row of rows) {
    snap[row.id] = row.months[monthIndex] ?? null;
  }
  snap["food"] = foodValue;
  return snap;
}
