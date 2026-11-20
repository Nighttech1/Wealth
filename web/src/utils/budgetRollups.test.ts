import { describe, expect, it } from "vitest";
import { budget2025Rows } from "../data/budget2025";
import { recalculateBudgetRollups } from "./budgetRollups";

describe("recalculateBudgetRollups", () => {
  it("суммирует line-строки в group", () => {
    const base = budget2025Rows.map((r) => ({
      ...r,
      months: [...r.months],
    }));
    const food = base.find((r) => r.id === "food")!;
    const rest = base.find((r) => r.id === "restaurants")!;
    food.months[3] = 30_000;
    rest.months[3] = 17_000;

    const rolled = recalculateBudgetRollups(base);
    const products = rolled.find((r) => r.id === "products-gr")!;
    expect(products.months[3]).toBe(47_000);
  });

  it("суммирует все line в section доходов", () => {
    const base = budget2025Rows.map((r) => ({
      ...r,
      months: [...r.months],
    }));
    base.find((r) => r.id === "income-gip")!.months[3] = 100_000;
    base.find((r) => r.id === "income-iis")!.months[3] = 41_000;

    const rolled = recalculateBudgetRollups(base);
    const income = rolled.find((r) => r.id === "income")!;
    expect(income.months[3]).toBe(141_000);
  });

  it("показывает null если подстроки пустые", () => {
    const base = budget2025Rows.map((r) => ({
      ...r,
      months: r.months.map(() => null as number | null),
    }));
    const rolled = recalculateBudgetRollups(base);
    expect(rolled.find((r) => r.id === "products-gr")!.months[3]).toBeNull();
  });
});
