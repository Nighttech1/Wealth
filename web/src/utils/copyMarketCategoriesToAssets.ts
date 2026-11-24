import { mockMarketPortfolio } from "../data/mockMarketPortfolio";
import type { AssetCategory, PortfolioSummary } from "../types/asset";

export const MARKET_PORTFOLIO_KEY = "finance-market-portfolio";
export const ASSETS_PORTFOLIO_KEY = "finance-portfolio";
export const MARKET_TO_ASSETS_MIGRATION_KEY = "finance-migrated-market-to-assets-v1";
export const ASSETS_WIDGET_ORDER_KEY = "finance-widget-order";
export const ASSETS_VISIBLE_CATS_KEY = "finance-visible-categories";

function parsePortfolio(raw: string | null): PortfolioSummary | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const p = parsed as PortfolioSummary;
    if (!Array.isArray(p.categories) || typeof p.netWorthRub !== "number") return null;
    return p;
  } catch {
    return null;
  }
}

/** Older clients copied this exact template when the market store was absent. */
export function matchesUnverifiedTemplate(category:AssetCategory):boolean {
  const sample=mockMarketPortfolio.categories.find(c=>c.id===category.id);
  if(!sample || sample.title!==category.title || sample.totalRub!==category.totalRub || sample.items.length!==category.items.length) return false;
  if(!category.items.every(i=>sample.items.some(s=>s.id===i.id && s.name===i.name && s.valueRub===i.valueRub))) return false;
  const market=parsePortfolio(localStorage.getItem(MARKET_PORTFOLIO_KEY));
  return !market?.categories.some(c=>c.id===category.id && isFilledMarketCategory(c));
}

export function isFilledMarketCategory(category: AssetCategory): boolean {
  if (category.totalRub > 0) return true;
  return category.items.some((item) => item.valueRub > 0);
}

function stripIcons(category: AssetCategory): AssetCategory {
  return {
    ...category,
    items: category.items.map(({ icon: _icon, ...item }) => item as AssetCategory["items"][number]),
  };
}

function recalcNetWorth(categories: AssetCategory[]): number {
  return categories.reduce((sum, category) => sum + (category.totalRub ?? 0), 0);
}

export function mergeMarketCategoriesIntoAssets(
  assets: PortfolioSummary,
  market: PortfolioSummary,
): { portfolio: PortfolioSummary; addedCategoryIds: string[] } {
  const existingIds = new Set(assets.categories.map((category) => category.id));
  const toAdd = market.categories
    .filter(isFilledMarketCategory)
    .filter((category) => !existingIds.has(category.id))
    .map(stripIcons);

  if (toAdd.length === 0) {
    return { portfolio: assets, addedCategoryIds: [] };
  }

  const categories = [...assets.categories, ...toAdd];
  return {
    portfolio: {
      ...assets,
      categories,
      netWorthRub: recalcNetWorth(categories),
    },
    addedCategoryIds: toAdd.map((category) => category.id),
  };
}

export interface CopyMarketCategoriesResult {
  changed: boolean;
  addedCategoryIds: string[];
}

/** Копирует заполненные категории фин. рынка в раздел «Активы» (localStorage). */
export function copyMarketCategoriesToAssets(
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
): CopyMarketCategoriesResult {
  if (storage.getItem(MARKET_TO_ASSETS_MIGRATION_KEY) === "1") {
    return { changed: false, addedCategoryIds: [] };
  }

  const market = parsePortfolio(storage.getItem(MARKET_PORTFOLIO_KEY));
  if (!market) return {changed:false,addedCategoryIds:[]};
  const assets =
    parsePortfolio(storage.getItem(ASSETS_PORTFOLIO_KEY)) ??
    ({
      netWorthRub: 0,
      changePercent: 0,
      currency: "RUB",
      categories: [],
    } satisfies PortfolioSummary);

  const { portfolio, addedCategoryIds } = mergeMarketCategoriesIntoAssets(assets, market);
  if (addedCategoryIds.length === 0) {
    storage.setItem(MARKET_TO_ASSETS_MIGRATION_KEY, "1");
    return { changed: false, addedCategoryIds: [] };
  }

  storage.setItem(ASSETS_PORTFOLIO_KEY, JSON.stringify(portfolio));

  try {
    const orderRaw = storage.getItem(ASSETS_WIDGET_ORDER_KEY);
    const order = orderRaw ? (JSON.parse(orderRaw) as string[]) : ["allocation"];
    const nextOrder = [...order];
    for (const categoryId of addedCategoryIds) {
      const widgetId = `category-${categoryId}`;
      if (!nextOrder.includes(widgetId)) nextOrder.push(widgetId);
    }
    storage.setItem(ASSETS_WIDGET_ORDER_KEY, JSON.stringify(nextOrder));

    const visibleRaw = storage.getItem(ASSETS_VISIBLE_CATS_KEY);
    const visible = visibleRaw ? (JSON.parse(visibleRaw) as string[]) : [];
    const visibleSet = new Set(visible);
    for (const categoryId of addedCategoryIds) visibleSet.add(categoryId);
    storage.setItem(ASSETS_VISIBLE_CATS_KEY, JSON.stringify([...visibleSet]));
  } catch {
    /* ignore */
  }

  storage.setItem(MARKET_TO_ASSETS_MIGRATION_KEY, "1");
  return { changed: true, addedCategoryIds };
}
