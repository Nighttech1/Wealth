import { describe, expect, it } from "vitest";
import { budget2025Rows, getBudgetRowsForYear, getBudgetTotalsForMonth } from "../data/budget2025";
import { addLineUnderRow } from "./budgetRowOps";
import { populateBudgetLineRows } from "./budgetLineSeed";

describe("budgetLineSeed", () => {
  it("заполняет строки line и пересчитывает итоги", () => {
    let rows = getBudgetRowsForYear(2025);
    rows = addLineUnderRow(rows, "income", "Доход 1");
    rows = addLineUnderRow(rows, "expenses", "Расход 1");
    const seeded = populateBudgetLineRows(rows, 2025);
    const lines = seeded.filter((r) => r.kind === "line");
    expect(lines.some((r) => r.months.some((v) => v !== null && v > 0))).toBe(true);

    const dec = 10;
    const totals = getBudgetTotalsForMonth(2025, dec, seeded);
    expect(totals.income).toBeGreaterThan(0);
    expect(totals.expense).toBeGreaterThan(0);
  });

  it("распределяет сумму группы по строкам", () => {
    const base = budget2025Rows.map((r) => ({
      ...r,
      months: r.months.map(() => null as number | null),
    }));
    const productsGr = base.find((r) => r.id === "products-gr")!;
    productsGr.months[5] = 30_000;
    const seeded = populateBudgetLineRows(base, 2025);
    const food = seeded.find((r) => r.id === "food")!;
    const restaurants = seeded.find((r) => r.id === "restaurants")!;
    expect((food.months[5] ?? 0) + (restaurants.months[5] ?? 0)).toBe(30_000);
  });
});

describe("assetItemQuickMetrics", () => {
  it("реэкспорт seed функций доступен", async () => {
    const mod = await import("./assetItemQuickMetrics");
    expect(typeof mod.seedValueRowsForItem).toBe("function");
  });
});
