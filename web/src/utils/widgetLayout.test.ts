import { describe, expect, it } from "vitest";
import {
  clampGridUnit,
  layoutForWidget,
  normalizeWidgetLayout,
  widgetGridClassName,
} from "./widgetLayout";
import {
  DEFAULT_CATEGORY_LAYOUT,
  DEFAULT_ALLOCATION_LAYOUT,
  DEFAULT_MARKET_CATEGORY_LAYOUT,
} from "../types/widgetLayout";

describe("widgetLayout", () => {
  it("clamps grid units to 1–6", () => {
    expect(clampGridUnit(0)).toBe(1);
    expect(clampGridUnit(3)).toBe(3);
    expect(clampGridUnit(9)).toBe(6);
    expect(clampGridUnit(NaN)).toBe(1);
  });

  it("normalizes partial layout with defaults", () => {
    const result = normalizeWidgetLayout({ gridCols: 3 }, DEFAULT_CATEGORY_LAYOUT);
    expect(result).toEqual({ gridCols: 3, gridRows: 1, donutSize: "small" });
  });

  it("returns allocation default for allocation widget", () => {
    const layout = layoutForWidget("allocation", {});
    expect(layout.gridCols).toBe(DEFAULT_ALLOCATION_LAYOUT.gridCols);
    expect(layout.gridRows).toBe(DEFAULT_ALLOCATION_LAYOUT.gridRows);
  });

  it("merges stored category layout", () => {
    const layout = layoutForWidget("category-gold", {
      "category-gold": { gridCols: 3, gridRows: 2, donutSize: "large" },
    });
    expect(layout).toEqual({ gridCols: 3, gridRows: 2, donutSize: "large" });
  });

  it("builds responsive grid class names", () => {
    expect(widgetGridClassName({ gridCols: 2, gridRows: 1, donutSize: "small" })).toContain(
      "col-span-6",
    );
    expect(widgetGridClassName({ gridCols: 2, gridRows: 1, donutSize: "small" })).toContain(
      "lg:col-span-2",
    );
    expect(widgetGridClassName({ gridCols: 4, gridRows: 2, donutSize: "medium" })).toContain(
      "lg:row-span-2",
    );
  });

  it("returns market category default when using market fallback", () => {
    const layout = layoutForWidget("category-etfs", {}, DEFAULT_MARKET_CATEGORY_LAYOUT);
    expect(layout.gridCols).toBe(DEFAULT_MARKET_CATEGORY_LAYOUT.gridCols);
    expect(layout.donutSize).toBe("small");
  });
});
