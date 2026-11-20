import { describe, expect, it } from "vitest";
import { mockMarketPortfolio } from "./mockMarketPortfolio";
import { INVESTMENT_CATEGORIES } from "./investmentsCsv";

describe("mockMarketPortfolio", () => {
  it("сумма категорий совпадает с CSV", () => {
    const csvSum = INVESTMENT_CATEGORIES.reduce((s, c) => s + c.amountRub, 0);
    expect(mockMarketPortfolio.netWorthRub).toBe(csvSum);
  });

  it("каждая категория содержит позиции", () => {
    for (const cat of mockMarketPortfolio.categories) {
      expect(cat.items.length).toBeGreaterThan(0);
      const sum = cat.items.reduce((s, i) => s + i.valueRub, 0);
      expect(sum).toBe(cat.totalRub);
    }
  });
});
