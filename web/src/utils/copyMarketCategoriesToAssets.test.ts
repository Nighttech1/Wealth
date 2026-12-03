import { describe, expect, it } from "vitest";
import {
  ASSETS_PORTFOLIO_KEY,
  ASSETS_VISIBLE_CATS_KEY,
  ASSETS_WIDGET_ORDER_KEY,
  MARKET_PORTFOLIO_KEY,
  MARKET_TO_ASSETS_MIGRATION_KEY,
  copyMarketCategoriesToAssets,
  isFilledMarketCategory,
  mergeMarketCategoriesIntoAssets,
} from "./copyMarketCategoriesToAssets";
import type { AssetCategory, PortfolioSummary } from "../types/asset";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

const marketCategory: AssetCategory = {
  id: "акции",
  title: "Акции",
  totalRub: 1_000,
  color: "#22d3ee",
  items: [{ id: "акции_0", name: "Учебная акция", valueRub: 1_000, metric: "5.2% год.", icon: null as never }],
};

describe("isFilledMarketCategory", () => {
  it("returns true when totalRub > 0", () => {
    expect(isFilledMarketCategory(marketCategory)).toBe(true);
  });

  it("returns false for empty category", () => {
    expect(
      isFilledMarketCategory({
        id: "empty",
        title: "Пусто",
        totalRub: 0,
        color: "#fff",
        items: [],
      }),
    ).toBe(false);
  });
});

describe("mergeMarketCategoriesIntoAssets", () => {
  it("adds only filled categories that are missing in assets", () => {
    const assets: PortfolioSummary = {
      netWorthRub: 100,
      changePercent: 0,
      currency: "RUB",
      categories: [
        {
          id: "liquidity",
          title: "Ликвидность",
          totalRub: 100,
          color: "#22d3ee",
          items: [],
        },
      ],
    };
    const market: PortfolioSummary = {
      netWorthRub: 1_000,
      changePercent: 0,
      currency: "RUB",
      categories: [
        marketCategory,
        {
          id: "криптовалюта",
          title: "Криптовалюта",
          totalRub: 0,
          color: "#64748b",
          items: [],
        },
      ],
    };

    const { portfolio, addedCategoryIds } = mergeMarketCategoriesIntoAssets(assets, market);
    expect(addedCategoryIds).toEqual(["акции"]);
    expect(portfolio.categories).toHaveLength(2);
    expect(portfolio.netWorthRub).toBe(100 + 1_000);
  });
});

describe("copyMarketCategoriesToAssets", () => {
  it("keeps an empty installation free of example holdings", () => {
    const storage=memoryStorage();
    expect(copyMarketCategoriesToAssets(storage).changed).toBe(false);
    expect(storage.getItem(ASSETS_PORTFOLIO_KEY)).toBeNull();
  });

  it("copies market categories once and updates widget order", () => {
    const storage = memoryStorage();
    storage.setItem(
      MARKET_PORTFOLIO_KEY,
      JSON.stringify({
        netWorthRub: 1_000,
        changePercent: 0,
        currency: "RUB",
        categories: [marketCategory],
      }),
    );
    storage.setItem(
      ASSETS_PORTFOLIO_KEY,
      JSON.stringify({
        netWorthRub: 0,
        changePercent: 0,
        currency: "RUB",
        categories: [],
      }),
    );
    storage.setItem(ASSETS_WIDGET_ORDER_KEY, JSON.stringify(["allocation"]));

    const first = copyMarketCategoriesToAssets(storage);
    expect(first.changed).toBe(true);
    expect(first.addedCategoryIds).toEqual(["акции"]);

    const assets = JSON.parse(storage.getItem(ASSETS_PORTFOLIO_KEY)!);
    expect(assets.categories).toHaveLength(1);
    expect(JSON.parse(storage.getItem(ASSETS_WIDGET_ORDER_KEY)!)).toEqual([
      "allocation",
      "category-акции",
    ]);
    expect(JSON.parse(storage.getItem(ASSETS_VISIBLE_CATS_KEY)!)).toEqual(["акции"]);

    const second = copyMarketCategoriesToAssets(storage);
    expect(second.changed).toBe(false);
    expect(storage.getItem(MARKET_TO_ASSETS_MIGRATION_KEY)).toBe("1");
  });
});
