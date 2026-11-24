import { describe, expect, it } from "vitest";
import { formatCurrentMonthLabel, getBudgetKpiContext, getCurrentBudgetContext } from "./budgetMonth";

describe("budgetMonth", () => {
  it("май 2026 для 31 мая 2026", () => {
    const label = formatCurrentMonthLabel(new Date("2026-05-31"));
    expect(label).toBe("май 2026 г.");
  });

  it("июнь 2026 для 1 июня 2026", () => {
    const label = formatCurrentMonthLabel(new Date("2026-06-01"));
    expect(label).toBe("июнь 2026 г.");
  });

  it("сопоставляет май с фискальным 2026 и индексом 2", () => {
    const ctx = getCurrentBudgetContext(new Date("2026-05-31"));
    expect(ctx).not.toBeNull();
    expect(ctx!.fiscalYear).toBe(2026);
    expect(ctx!.monthIndex).toBe(3);
    expect(ctx!.monthName).toBe("Май");
  });

  it("KPI в июне показывает июнь", () => {
    const ctx = getBudgetKpiContext(new Date("2026-06-15"));
    expect(ctx).not.toBeNull();
    expect(ctx!.monthIndex).toBe(4);
    expect(ctx!.monthName).toBe("Июнь");
    expect(ctx!.fullLabel).toBe("июнь 2026 г.");
  });
});
