import { describe, expect, it } from "vitest";
import { getBudgetRowsForYear, getBudgetTotalsForMonth } from "../data/budget2025";
import { recalculateBudgetRollups } from "./budgetRollups";
import { getBudgetKpiContext } from "./budgetMonth";

describe("budget KPI context", () => {
  it("KPI использует rollup-строки выбранного фискального года", () => {
    const ctx = getBudgetKpiContext(new Date(2026, 4, 31)); // май 2026 → KPI апрель
    expect(ctx?.monthName).toBe("Апрель");
    expect(ctx?.fiscalYear).toBe(2026);

    const rows = recalculateBudgetRollups(
      getBudgetRowsForYear(ctx!.fiscalYear).map((r) => ({ ...r, months: [...r.months] })),
    );
    const totals = getBudgetTotalsForMonth(ctx!.fiscalYear, ctx!.monthIndex, rows);
    expect(typeof totals.income).toBe("number");
    expect(typeof totals.expense).toBe("number");
  });
});
