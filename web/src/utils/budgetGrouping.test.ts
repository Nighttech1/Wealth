import { describe, expect, it } from "vitest";
import { budget2025Rows } from "../data/budget2025";
import { isBudgetRowCollapsible, isBudgetRowVisible } from "./budgetGrouping";

describe("budgetGrouping", () => {
  it("section всегда виден", () => {
    expect(isBudgetRowVisible(budget2025Rows, 0, new Set())).toBe(true);
  });

  it("скрывает дочерние строки при свёрнутой группе", () => {
    const incomeGroupIdx = budget2025Rows.findIndex((r) => r.id === "income-active-gr");
    const lineIdx = budget2025Rows.findIndex((r) => r.id === "income-gip");
    expect(isBudgetRowVisible(budget2025Rows, lineIdx, new Set(["income-active-gr"]))).toBe(
      false,
    );
    expect(isBudgetRowVisible(budget2025Rows, lineIdx, new Set())).toBe(true);
    expect(isBudgetRowCollapsible(budget2025Rows[incomeGroupIdx])).toBe(true);
  });
});
