import type { AssetCategory, AssetItem } from "../types/asset";
import { computeAssetMetricRows } from "./assetMetrics";
import { loadAssetDetail } from "./assetDetailStore";
import { enrichPortfolioValueRows } from "./planFactAutomation";
import {
  buildCalendarMonthColumnsForYear,
  calendarMonthId,
  isCurrentCalendarMonth,
  type CalendarMonth,
} from "./calendarMonths";
import { getSnapshotValue, loadSnapshots, type SnapshotStore } from "./assetDynamicsSnapshots";

export type DynamicsScale = "month" | "quarter" | "half_year" | "year";

export interface DynamicsColumn {
  id: string;
  label: string;
  calendarMonths: CalendarMonth[];
}

export interface BuiltDynamicsRow {
  id: string;
  label: string;
  months: Record<string, number | null>;
  kind: "category" | "asset" | "total" | "invest_income";
  categoryId?: string;
  categoryColor?: string;
  parentCategoryId?: string;
  isTotal?: boolean;
  isInvestIncome?: boolean;
  note?: string;
}

/** Значение на конец периода — последний месяц с данными */
export function getPeriodDisplayValue(values: (number | null)[]): number | null {
  for (let i = values.length - 1; i >= 0; i--) {
    const v = values[i];
    if (typeof v === "number") return v;
  }
  return null;
}

function getColumnsForScale(
  scale: DynamicsScale,
  selectedYear: number,
): DynamicsColumn[] {
  const calendarCols = buildCalendarMonthColumnsForYear(selectedYear);
  if (calendarCols.length === 0) return [];

  if (scale === "month") {
    return calendarCols.map((c) => ({
      id: c.id,
      label: c.label,
      calendarMonths: [c],
    }));
  }

  if (scale === "quarter") {
    const out: DynamicsColumn[] = [];
    for (let i = 0; i < calendarCols.length; i += 3) {
      const chunk = calendarCols.slice(i, i + 3);
      if (chunk.length === 0) continue;
      const last = chunk[chunk.length - 1]!;
      out.push({
        id: `q-${last.id}`,
        label: `Q${Math.floor(last.month / 3) + 1} ${String(last.year).slice(-2)}`,
        calendarMonths: chunk,
      });
    }
    return out;
  }

  if (scale === "half_year") {
    const out: DynamicsColumn[] = [];
    for (let i = 0; i < calendarCols.length; i += 6) {
      const chunk = calendarCols.slice(i, i + 6);
      if (chunk.length === 0) continue;
      const last = chunk[chunk.length - 1]!;
      out.push({
        id: `h-${last.id}`,
        label: `H${last.month < 6 ? 1 : 2} ${last.year}`,
        calendarMonths: chunk,
      });
    }
    return out;
  }

  return [
    {
      id: `y-${selectedYear}`,
      label: String(selectedYear),
      calendarMonths: calendarCols,
    },
  ];
}

const MONTH_NAME_TO_INDEX: Record<string, number> = {
  Январь: 0,
  Февраль: 1,
  Март: 2,
  Апрель: 3,
  Май: 4,
  Июнь: 5,
  Июль: 6,
  Август: 7,
  Сентябрь: 8,
  Октябрь: 9,
  Ноябрь: 10,
  Декабрь: 11,
};

function getAssetCalendarValue(
  assetId: string,
  col: CalendarMonth,
  store: SnapshotStore,
  portfolioValue: number,
  isCurrentMonth: boolean,
): number | null {
  const snap = getSnapshotValue(store, col.id, assetId);
  if (snap !== undefined) return snap;
  if (isCurrentMonth) return portfolioValue;
  return null;
}

export function buildAssetDynamicsTable(
  categories: AssetCategory[],
  scale: DynamicsScale,
  selectedYear: number,
  now = new Date(),
  snapshotStorageKey?: string,
): { columns: DynamicsColumn[]; rows: BuiltDynamicsRow[] } {
  const store = loadSnapshots(snapshotStorageKey);
  const columns = getColumnsForScale(scale, selectedYear);
  const groupedRows: BuiltDynamicsRow[] = [];

  for (const cat of categories) {
    const assetRows: BuiltDynamicsRow[] = [];

    for (const item of cat.items) {
      const displayMonths: Record<string, number | null> = {};
      for (const col of columns) {
        const vals: (number | null)[] = [];
        for (const cm of col.calendarMonths) {
          const current = isCurrentCalendarMonth(cm, now);
          vals.push(cat.observed && current ? (item.unpriced ? null : item.valueRub) :
            getAssetCalendarValue(
              item.id,
              cm,
              store,
              item.valueRub,
              current,
            ),
          );
        }
        displayMonths[col.id] = getPeriodDisplayValue(vals);
      }

      assetRows.push({
        id: item.id,
        label: item.name,
        kind: "asset",
        months: displayMonths,
        categoryId: cat.id,
        categoryColor: cat.color,
        parentCategoryId: cat.id,
      });
    }

    const categoryMonths: Record<string, number | null> = {};
    for (const col of columns) {
      let sum = 0;
      let has = false;
      for (const row of assetRows) {
        const v = row.months[col.id];
        if (typeof v === "number") {
          sum += v;
          has = true;
        }
      }
      categoryMonths[col.id] = cat.observed && col.calendarMonths.some(cm => isCurrentCalendarMonth(cm,now))
        ? cat.totalRub : has ? sum : null;
    }

    groupedRows.push({
      id: `cat-${cat.id}`,
      label: cat.title,
      kind: "category",
      months: categoryMonths,
      categoryId: cat.id,
      categoryColor: cat.color,
    });
    groupedRows.push(...assetRows);
  }

  const dataRows = groupedRows.filter((r) => r.kind === "category");

  const totals: Record<string, number | null> = {};
  for (const col of columns) {
    let sum = 0;
    let has = false;
    for (const row of dataRows) {
      const v = row.months[col.id];
      if (typeof v === "number") {
        sum += v;
        has = true;
      }
    }
    totals[col.id] = has ? sum : null;
  }

  const investMonths: Record<string, number | null> = {};
  for (const col of columns) {
    investMonths[col.id] = null;
  }

  const rows: BuiltDynamicsRow[] = [
    ...groupedRows,
    {
      id: "total",
      label: "Итого",
      kind: "total",
      months: totals,
      isTotal: true,
    },
    {
      id: "invest-income",
      label: "Инвест доход",
      kind: "invest_income",
      months: investMonths,
      isInvestIncome: true,
      note: "купон/див",
    },
  ];

  return { columns, rows };
}

export function buildCategoryDonutSlices(
  categories: AssetCategory[],
  columnId: string,
  tableRows: BuiltDynamicsRow[],
): { name: string; value: number; color: string }[] {
  const slices: { name: string; value: number; color: string }[] = [];

  for (const cat of categories) {
    const root = tableRows.find(row => row.kind === "category" && row.categoryId === cat.id);
    const sum = root?.months[columnId] ?? 0;
    if (sum > 0) {
      slices.push({ name: cat.title, value: sum, color: cat.color });
    }
  }

  return slices;
}

export const DYNAMICS_SCALE_OPTIONS: { id: DynamicsScale; label: string }[] = [
  { id: "month", label: "Месяц" },
  { id: "quarter", label: "Квартал" },
  { id: "half_year", label: "Полгода" },
  { id: "year", label: "Год" },
];

export function isDynamicsRowVisible(
  rows: BuiltDynamicsRow[],
  index: number,
  expandedCategories: Set<string>,
): boolean {
  const row = rows[index];
  if (row.kind === "category" || row.kind === "total" || row.kind === "invest_income") {
    return true;
  }
  if (row.kind === "asset" && row.parentCategoryId) {
    return expandedCategories.has(row.parentCategoryId);
  }
  return true;
}

const MONTH_SHORT_LABELS = [
  "Янв", "Фев", "Мар", "Апр", "Май", "Июн",
  "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек",
] as const;

function periodLabelForColumn(col: DynamicsColumn): string | null {
  const last = col.calendarMonths[col.calendarMonths.length - 1];
  if (!last) return null;
  return `${MONTH_SHORT_LABELS[last.month]} ${last.year}`;
}

/** Генерация прибыли и рентабельность для актива на выбранный столбец */
export function computeAssetDynamicsExtras(
  item: AssetItem,
  col: DynamicsColumn,
): { profit: number | null; profitability: number | null } {
  const period = periodLabelForColumn(col);
  if (!period) return { profit: null, profitability: null };

  const stored = loadAssetDetail(item.id);
  const valueRows = stored?.valueRows?.length ? stored.valueRows : [];
  const profitRows = stored?.profitRows?.length ? stored.profitRows : [];
  const labels = new Set(col.calendarMonths.map(m=>MONTH_SHORT_LABELS[m.month]+" "+m.year));
  const payments = profitRows.filter(r=>labels.has(r.period));
  const profit = payments.length ? payments.reduce((sum,r)=>sum+r.fact,0) : null;
  if (!valueRows.length) return {profit,profitability:null};

  const enriched = enrichPortfolioValueRows(valueRows);
  const roiRows = computeAssetMetricRows("roi", enriched, profitRows);

  const roi = [...roiRows].reverse().find(row=>labels.has(row.period));
  return {profit, profitability:roi?.fact ?? null};
}

export type DynamicsExtras = { profit: number | null; profitability: number | null };

export function buildDynamicsExtrasGrid(
  categories: AssetCategory[],
  columns: DynamicsColumn[],
  rows: BuiltDynamicsRow[],
): Map<string, Map<string, DynamicsExtras>> {
  const grid = new Map<string, Map<string, DynamicsExtras>>();

  const ensure = (rowId: string, colId: string): DynamicsExtras => {
    let rowMap = grid.get(rowId);
    if (!rowMap) {
      rowMap = new Map();
      grid.set(rowId, rowMap);
    }
    let cell = rowMap.get(colId);
    if (!cell) {
      cell = { profit: null, profitability: null };
      rowMap.set(colId, cell);
    }
    return cell;
  };

  for (const col of columns) {
    for (const cat of categories) {
      const catExtras = aggregateDynamicsExtras(cat.items, col);
      const catCell = ensure(`cat-${cat.id}`, col.id);
      catCell.profit = catExtras.profit;
      catCell.profitability = catExtras.profitability;

      for (const item of cat.items) {
        const itemExtras = computeAssetDynamicsExtras(item, col);
        const itemCell = ensure(item.id, col.id);
        itemCell.profit = itemExtras.profit;
        itemCell.profitability = itemExtras.profitability;
      }
    }

    const allItems = categories.flatMap((c) => c.items);
    const totalExtras = aggregateDynamicsExtras(allItems, col);
    const totalCell = ensure("total", col.id);
    totalCell.profit = totalExtras.profit;
    totalCell.profitability = totalExtras.profitability;

    const investRow = rows.find((r) => r.kind === "invest_income");
    if (investRow) {
      const v = investRow.months[col.id];
      const investCell = ensure("invest-income", col.id);
      investCell.profit = typeof v === "number" ? v : null;
      investCell.profitability = null;
    }
  }

  return grid;
}

export function aggregateDynamicsExtras(
  items: AssetItem[],
  col: DynamicsColumn,
): DynamicsExtras {
  let profitSum = 0;
  let profitHas = false;
  let weightedRoi = 0;
  let weightSum = 0;

  for (const item of items) {
    const { profit, profitability } = computeAssetDynamicsExtras(item, col);
    if (typeof profit === "number") {
      profitSum += profit;
      profitHas = true;
    }
    if (typeof profit === "number" && typeof profitability === "number" && item.valueRub > 0) {
      weightedRoi += profitability * item.valueRub;
      weightSum += item.valueRub;
    }
  }

  return {
    profit: profitHas ? profitSum : null,
    profitability: weightSum > 0 ? Math.round((weightedRoi / weightSum) * 10) / 10 : null,
  };
}

export { calendarMonthId, MONTH_NAME_TO_INDEX };
