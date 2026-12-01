import { describe, expect, it } from "vitest";
import {
  buildCashFlowFromBudget,
  extendedCashFlowHistory,
  sliceCashFlowHistory,
} from "./cashFlowExtended";
import { budget2025Rows, getBudgetRowsForYear } from "./budget2025";

describe("cashFlowExtended", () => {
  it("содержит 60 месяцев истории", () => {
    expect(extendedCashFlowHistory).toHaveLength(60);
  });

  it("режет историю по масштабу графика", () => {
    expect(sliceCashFlowHistory(3)).toHaveLength(3);
    expect(sliceCashFlowHistory(60)).toHaveLength(60);
  });

  it("строит cash flow из данных бюджета", () => {
    const rows = budget2025Rows.map((r) => ({ ...r, months: [...r.months] }));
    const history = buildCashFlowFromBudget({ "2025": rows }, [2025]);
    expect(history.length).toBeGreaterThan(0);
    expect(history.some((p) => p.income > 0)).toBe(true);
  });

  it("возвращает пустую историю для пустого шаблона", () => {
    const rows = getBudgetRowsForYear(2026);
    const history = buildCashFlowFromBudget({ "2026": rows }, [2026]);
    expect(history).toEqual([]);
  });
});

it("относит февраль к первому месяцу фискального года, январь к следующему календарному году", () => {
  const income = getBudgetRowsForYear(2026).find(row => row.id === "income")!;
  const expense = getBudgetRowsForYear(2026).find(row => row.id === "expenses")!;
  income.months[0] = 10;
  expense.months[11] = 2;
  expect(buildCashFlowFromBudget({2026:[income,expense]},[2026]).map(c=>c.month)).toEqual(["Фев 26","Янв 27"]);
});
