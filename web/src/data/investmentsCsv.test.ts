import { describe, expect, it } from "vitest";
import {
  INVESTMENT_CATEGORIES,
  PORTFOLIO_TOTAL_PROFITABILITY,
  PORTFOLIO_TOTAL_RUB,
} from "./investmentsCsv";

describe("investmentsCsv", () => {
  it("сумма категорий совпадает с итогом примера", () => {
    const sum = INVESTMENT_CATEGORIES.reduce((s, c) => s + c.amountRub, 0);
    expect(sum).toBeCloseTo(PORTFOLIO_TOTAL_RUB, 0);
  });

  it("прибыль равна сумме прибыли по категориям", () => {
    expect(PORTFOLIO_TOTAL_PROFITABILITY).toBe(INVESTMENT_CATEGORIES.reduce((sum, item) => sum + item.summaryProfitability, 0));
  });

  it("все 5 категорий из файла на месте", () => {
    expect(INVESTMENT_CATEGORIES.map((c) => c.type)).toEqual([
      "Акции",
      "Облигации",
      "Фондовый рынок (прочее)",
      "Валюта и вклады",
      "Криптовалюта",
    ]);
  });
});
