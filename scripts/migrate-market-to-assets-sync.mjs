/**
 * Серверная миграция: копирует заполненные категории фин. рынка в раздел «Активы»
 * в снимке sync state (PostgreSQL через API).
 *
 * Запуск:
 *   node scripts/migrate-market-to-assets-sync.mjs
 *   node scripts/migrate-market-to-assets-sync.mjs https://wealth.nighttech.ru
 */
const base = (process.argv[2] ?? "https://wealth.nighttech.ru").replace(/\/$/, "");
const urls = [`${base}/data-sync/state`, `${base}/api/v1/sync/state`];

const MARKET_KEY = "finance-market-portfolio";
const ASSETS_KEY = "finance-portfolio";
const MIGRATION_KEY = "finance-migrated-market-to-assets-v1";
const WIDGET_ORDER_KEY = "finance-widget-order";
const VISIBLE_CATS_KEY = "finance-visible-categories";

function parsePortfolio(raw) {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (!p || !Array.isArray(p.categories) || typeof p.netWorthRub !== "number") return null;
    return p;
  } catch {
    return null;
  }
}

function isFilled(category) {
  if (category.totalRub > 0) return true;
  return (category.items ?? []).some((item) => item.valueRub > 0);
}

function stripIcons(category) {
  return {
    ...category,
    items: (category.items ?? []).map(({ icon, ...item }) => item),
  };
}

function merge(assets, market) {
  const existing = new Set(assets.categories.map((c) => c.id));
  const toAdd = market.categories.filter(isFilled).filter((c) => !existing.has(c.id)).map(stripIcons);
  if (toAdd.length === 0) return { portfolio: assets, added: [] };
  const categories = [...assets.categories, ...toAdd];
  const netWorthRub = categories.reduce((s, c) => s + (c.totalRub ?? 0), 0);
  return { portfolio: { ...assets, categories, netWorthRub }, added: toAdd.map((c) => c.id) };
}

async function fetchState() {
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      return { url, data: await res.json() };
    } catch {
      /* next */
    }
  }
  throw new Error("Не удалось получить sync state");
}

async function putState(putUrl, keys, updatedAt) {
  const res = await fetch(putUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      keys,
      updated_at: new Date().toISOString(),
      forceEmptySync: false,
    }),
  });
  if (res.status === 409) {
    const detail = await res.json();
    throw new Error(`Конфликт синхронизации: ${JSON.stringify(detail)}`);
  }
  if (!res.ok) {
    throw new Error(`PUT ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

async function main() {
  const { url: getUrl, data } = await fetchState();
  const putUrl = getUrl.replace(/\/state$/, "/state");
  const keys = { ...(data.keys ?? {}) };

  if (keys[MIGRATION_KEY] === "1") {
    console.log("Миграция уже выполнена на сервере.");
    return;
  }

  const market = parsePortfolio(keys[MARKET_KEY]);
  if (!market) {
    console.log("На сервере нет finance-market-portfolio — миграция пропущена.");
    keys[MIGRATION_KEY] = "1";
    await putState(putUrl, keys, data.updated_at);
    return;
  }

  const assets =
    parsePortfolio(keys[ASSETS_KEY]) ??
    ({ netWorthRub: 0, changePercent: 0, currency: "RUB", categories: [] });

  const { portfolio, added } = merge(assets, market);
  if (added.length === 0) {
    console.log("Нечего копировать — все категории уже в активах.");
    keys[MIGRATION_KEY] = "1";
    await putState(putUrl, keys, data.updated_at);
    return;
  }

  keys[ASSETS_KEY] = JSON.stringify(portfolio);
  keys[MIGRATION_KEY] = "1";

  const order = keys[WIDGET_ORDER_KEY] ? JSON.parse(keys[WIDGET_ORDER_KEY]) : ["allocation"];
  for (const id of added) {
    const wid = `category-${id}`;
    if (!order.includes(wid)) order.push(wid);
  }
  keys[WIDGET_ORDER_KEY] = JSON.stringify(order);

  const visible = keys[VISIBLE_CATS_KEY] ? JSON.parse(keys[VISIBLE_CATS_KEY]) : [];
  const visibleSet = new Set(visible);
  for (const id of added) visibleSet.add(id);
  keys[VISIBLE_CATS_KEY] = JSON.stringify([...visibleSet]);

  await putState(putUrl, keys, data.updated_at);
  console.log(`OK: добавлено категорий в активы: ${added.join(", ")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
