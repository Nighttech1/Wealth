import { describe, expect, it } from "vitest";
import { budget2025Rows } from "../data/budget2025";
import {
  buildBudgetMonthCopyPatch,
  parseCopyMonthPair,
  parseMonthIndex,
} from "./budgetMonthCopy";

describe("budgetMonthCopy", () => {
  it("распознаёт копирование мая в август", () => {
    const pair = parseCopyMonthPair(
      "скопируй во все ячейки августа 2026 года значения мая 2026 года",
    );
    expect(pair).toEqual({ from: 3, to: 6 });
  });

  it("parseMonthIndex для мая после добавления февраля", () => {
    expect(parseMonthIndex("мая 2026")).toBe(3);
    expect(parseMonthIndex("февраль")).toBe(0);
  });

  it("копирует значения line-строк между месяцами", () => {
    const rows = budget2025Rows.map((r) => ({
      ...r,
      months: [...r.months],
    }));
    const food = rows.find((r) => r.id === "food")!;
    food.months[3] = 25_000;

    const patch = buildBudgetMonthCopyPatch(rows, 3, 6);
    const foodPatch = patch.find((r) => r.id === "food")!;
    expect(foodPatch.months[6]).toBe(25_000);
    expect(foodPatch.months[3]).toBe(25_000);
  });
});
