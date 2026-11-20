import { describe, expect, it } from "vitest";
import {
  budget2025Rows,
  getBudgetPlanFactForMonth,
  getBudgetRowsForYear,
  getBudgetTotalsForMonth,
} from "./budget2025";

describe("budget2025", () => {
  it("минимальный шаблон содержит только доход и расход", () => {
    const rows = getBudgetRowsForYear(2025);
    expect(rows.filter((r) => r.kind === "section")).toHaveLength(2);
    expect(rows.map((r) => r.id)).toEqual(["income", "expenses"]);
  });

  it("полный демо-набор содержит разделы доходов и расходов", () => {
    const labels = budget2025Rows.map((r) => r.label);
    expect(labels).toContain("Եկամուտ (Доход)");
    expect(labels).toContain("Ծախսեր (Расходы)");
    expect(labels).toContain("Платные сервисы");
  });

  it("декабрьские итоги из полной таблицы", () => {
    const dec = 10;
    const rows = budget2025Rows.map((r) => ({ ...r, months: [...r.months] }));
    const t = getBudgetTotalsForMonth(2025, dec, rows);
    expect(t.income).toBe(200_800);
    expect(t.expense).toBe(149_000);
  });

  it("возвращает минимальный шаблон для 2026", () => {
    const rows2025 = getBudgetRowsForYear(2025);
    const rows = getBudgetRowsForYear(2026);
    expect(rows.length).toBe(rows2025.length);
    expect(rows.every((r) => r.months.every((v) => v === null))).toBe(true);
  });

  it("plan/fact для текущего месяца", () => {
    const pf = getBudgetPlanFactForMonth(2026, 3);
    expect(pf.monthLabel).toBe("Май");
    expect(pf.income.fact).toBeDefined();
  });
});
