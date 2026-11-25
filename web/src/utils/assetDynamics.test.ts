import { describe, expect, it } from "vitest";
import { mockPortfolio } from "../data/mockAssets";
import {
  buildAssetDynamicsTable,
  buildCategoryDonutSlices,
  buildDynamicsExtrasGrid,
  computeAssetDynamicsExtras,
  DYNAMICS_SCALE_OPTIONS,
  getPeriodDisplayValue,
  isDynamicsRowVisible,
} from "./assetDynamics";

describe("DYNAMICS_SCALE_OPTIONS", () => {
  it("не содержит масштаб «3 года»", () => {
    expect(DYNAMICS_SCALE_OPTIONS.map((o) => o.label)).not.toContain("3 года");
  });
});

describe("getPeriodDisplayValue", () => {
  it("берёт значение последнего месяца периода, не сумму", () => {
    expect(getPeriodDisplayValue([10, 20, 30])).toBe(30);
    expect(getPeriodDisplayValue([10, 20])).toBe(20);
    expect(getPeriodDisplayValue([null, 15])).toBe(15);
  });
});

describe("buildAssetDynamicsTable", () => {
  const now = new Date("2026-05-31");

  it("строит столбцы только выбранного года", () => {
    const { rows, columns } = buildAssetDynamicsTable(
      mockPortfolio.categories,
      "month",
      2026,
      now,
    );
    expect(columns.length).toBe(12);
    expect(columns.every((c) => c.calendarMonths.every((m) => m.year === 2026))).toBe(true);
    expect(columns.some((c) => c.id === "2026-05")).toBe(true);
    expect(columns.some((c) => c.id.startsWith("2025-"))).toBe(false);
    const categoryRows = rows.filter((r) => r.kind === "category");
    const assetRows = rows.filter((r) => r.kind === "asset");
    expect(categoryRows.length).toBe(mockPortfolio.categories.length);
    expect(assetRows.length).toBe(
      mockPortfolio.categories.reduce((s, c) => s + c.items.length, 0),
    );
  });

  it("суммирует активы в строке категории", () => {
    const { rows, columns } = buildAssetDynamicsTable(
      mockPortfolio.categories,
      "month",
      2026,
      now,
    );
    const col = columns.find((c) => c.id === "2026-05")!;
    const liquidity = rows.find((r) => r.id === "cat-liquidity")!;
    const assetSum = rows
      .filter((r) => r.kind === "asset" && r.parentCategoryId === "liquidity")
      .reduce((s, r) => s + (r.months[col.id] ?? 0), 0);
    expect(liquidity.months[col.id]).toBe(assetSum);
  });

  it("квартал: значение из последнего месяца квартала", () => {
    const { rows, columns } = buildAssetDynamicsTable(
      mockPortfolio.categories,
      "quarter",
      2026,
      now,
    );
    expect(columns.length).toBeGreaterThan(0);
    const cash = rows.find((r) => r.id === "cash");
    const lastCol = columns[columns.length - 1]!;
    expect(cash?.months[lastCol.id]).toBeDefined();
  });
});

describe("isDynamicsRowVisible", () => {
  it("скрывает активы свёрнутой категории", () => {
    const { rows } = buildAssetDynamicsTable(
      mockPortfolio.categories,
      "month",
      2026,
      new Date("2026-05-31"),
    );
    const cashIdx = rows.findIndex((r) => r.id === "cash");
    expect(isDynamicsRowVisible(rows, cashIdx, new Set(["liquidity"]))).toBe(true);
    expect(isDynamicsRowVisible(rows, cashIdx, new Set())).toBe(false);
  });
});

describe("buildCategoryDonutSlices", () => {
  it("группирует по категориям для выбранной колонки", () => {
    const { rows, columns } = buildAssetDynamicsTable(
      mockPortfolio.categories,
      "month",
      2026,
      new Date("2026-05-31"),
    );
    const col = columns.find((c) => c.id === "2026-05") ?? columns[columns.length - 1]!;
    const slices = buildCategoryDonutSlices(mockPortfolio.categories, col.id, rows);
    expect(slices.length).toBeGreaterThan(0);
    expect(slices.every((s) => s.value > 0)).toBe(true);
  });

  it("считает генерацию прибыли и рентабельность для актива", () => {
    const { columns } = buildAssetDynamicsTable(
      mockPortfolio.categories,
      "month",
      2026,
      new Date("2026-06-08"),
    );
    const mayCol = columns.find((c) => c.id === "2026-05");
    const item = mockPortfolio.categories[0]!.items[0]!;
    if (!mayCol) return;
    const extras = computeAssetDynamicsExtras(item, mayCol);
    expect(extras.profit).toBeNull();
    expect(extras.profitability).toBeNull();
  });

  it("строит сетку прибыли и рентабельности для каждого месяца", () => {
    const { columns, rows } = buildAssetDynamicsTable(
      mockPortfolio.categories,
      "month",
      2026,
      new Date("2026-06-08"),
    );
    const grid = buildDynamicsExtrasGrid(mockPortfolio.categories, columns, rows);
    const item = mockPortfolio.categories[0]!.items[0]!;
    const mayCol = columns.find((c) => c.id === "2026-05");
    const junCol = columns.find((c) => c.id === "2026-06");
    expect(mayCol).toBeDefined();
    expect(junCol).toBeDefined();
    expect(grid.get(item.id)?.get(mayCol!.id)?.profit).toBeDefined();
    expect(grid.get(item.id)?.get(junCol!.id)?.profitability).toBeDefined();
  });
});

it("uses the broker's account valuation even when only part of the holdings are priced", () => {
  const account = {...mockPortfolio.categories[0]!, observed:"2026-05-31T12:00:00Z", totalRub:1234,
    items:[{...mockPortfolio.categories[0]!.items[0]!,valueRub:500}]};
  const {rows}=buildAssetDynamicsTable([account], "month", 2026, new Date(2026,4,31));
  expect(rows.find(r=>r.kind==="total")!.months["2026-05"]).toBe(1234);
  expect(buildCategoryDonutSlices([account],"2026-05",rows)[0]!.value).toBe(1234);
});
