import {
  DEFAULT_ALLOCATION_LAYOUT,
  DEFAULT_CATEGORY_LAYOUT,
  GRID_COLUMNS,
  type DonutSize,
  type WidgetLayoutConfig,
} from "../types/widgetLayout";

export function clampGridUnit(value: number, min = 1, max = GRID_COLUMNS): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function normalizeWidgetLayout(
  raw: Partial<WidgetLayoutConfig> | undefined,
  fallback: WidgetLayoutConfig,
): WidgetLayoutConfig {
  const gridCols = clampGridUnit(raw?.gridCols ?? fallback.gridCols);
  const gridRows = clampGridUnit(raw?.gridRows ?? fallback.gridRows);
  const donutSize: DonutSize =
    raw?.donutSize === "medium" || raw?.donutSize === "large" || raw?.donutSize === "small"
      ? raw.donutSize
      : (fallback.donutSize ?? "small");
  return { gridCols, gridRows, donutSize };
}

export function layoutForWidget(
  widgetId: string,
  stored: Record<string, WidgetLayoutConfig>,
  categoryFallback: WidgetLayoutConfig = DEFAULT_CATEGORY_LAYOUT,
): WidgetLayoutConfig {
  const fallback =
    widgetId === "allocation" ? DEFAULT_ALLOCATION_LAYOUT : categoryFallback;
  return normalizeWidgetLayout(stored[widgetId], fallback);
}

export function gridItemStyle(layout: WidgetLayoutConfig): {
  gridColumn: string;
  gridRow: string;
} {
  return {
    gridColumn: `span ${layout.gridCols}`,
    gridRow: `span ${layout.gridRows}`,
  };
}

/** На мобильных — полная ширина; на lg+ — заданный span. */
export function widgetGridClassName(layout: WidgetLayoutConfig): string {
  const col = clampGridUnit(layout.gridCols);
  const row = clampGridUnit(layout.gridRows);
  const colClass =
    col === 1
      ? "lg:col-span-1"
      : col === 2
        ? "lg:col-span-2"
        : col === 3
          ? "lg:col-span-3"
          : col === 4
            ? "lg:col-span-4"
            : col === 5
              ? "lg:col-span-5"
              : "lg:col-span-6";
  const rowClass =
    row === 1
      ? "lg:row-span-1"
      : row === 2
        ? "lg:row-span-2"
        : row === 3
          ? "lg:row-span-3"
          : row === 4
            ? "lg:row-span-4"
            : row === 5
              ? "lg:row-span-5"
              : "lg:row-span-6";
  return `col-span-6 ${colClass} row-span-1 ${rowClass}`;
}

export function isValidWidgetLayoutStore(value: unknown): value is Record<string, WidgetLayoutConfig> {
  if (!value || typeof value !== "object") return false;
  for (const v of Object.values(value as Record<string, unknown>)) {
    if (!v || typeof v !== "object") return false;
    const o = v as WidgetLayoutConfig;
    if (typeof o.gridCols !== "number" || typeof o.gridRows !== "number") return false;
  }
  return true;
}
