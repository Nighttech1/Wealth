import { describe, expect, it } from "vitest";
import { budget2025Rows } from "../data/budget2025";
import { buildBudgetGroupSlices } from "./budgetDistribution";

describe("budgetDistribution", () => {
  it("строит срезы и для line, и для group под разделом", () => {
    const dec = 10;
    const rows = budget2025Rows.map((r) => ({ ...r, months: [...r.months] }));
    const rent = rows.find((r) => r.id === "rent")!;
    rent.months[dec] = 40_000;
    const slices = buildBudgetGroupSlices(rows, dec, "expenses");
    expect(slices.some((s) => s.name === rent.label && s.value === 40_000)).toBe(true);
  });
});
