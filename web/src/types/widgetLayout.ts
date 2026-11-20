export type DonutSize = "small" | "medium" | "large";

export interface WidgetLayoutConfig {
  /** Ширина в колонках сетки (1–6). */
  gridCols: number;
  /** Высота в строках сетки (1–6). */
  gridRows: number;
  /** Размер доната внутри виджета категории. */
  donutSize?: DonutSize;
}

export const GRID_COLUMNS = 6;
export const GRID_ROW_HEIGHT_PX = 420;
export const GRID_GAP_PX = 24;

export const DEFAULT_ALLOCATION_LAYOUT: WidgetLayoutConfig = {
  gridCols: 4,
  gridRows: 1,
};

export const DEFAULT_CATEGORY_LAYOUT: WidgetLayoutConfig = {
  gridCols: 2,
  gridRows: 1,
  donutSize: "small",
};

/** Финансовый рынок: виджеты категорий были ~25% ширины (1 колонка из 6). */
export const DEFAULT_MARKET_CATEGORY_LAYOUT: WidgetLayoutConfig = {
  gridCols: 1,
  gridRows: 1,
  donutSize: "small",
};
