import type { AssetCategory, AssetItem } from "../types/asset";
import { loadAssetDetail } from "./assetDetailStore";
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

export type DynamicsExtras = {
  profit: number | null;
  profitability: number | null;
  gain?: number;
  invested?: number;
  roiBasis?: string;
};

export function periodReturn(profit: number | null, gain: number, invested: number, roiBasis: string): DynamicsExtras {
  if (!Number.isFinite(gain) || !Number.isFinite(invested) || invested <= 0) return {profit, profitability:null};
  return {profit, gain, invested, profitability:100 * gain / invested, roiBasis};
}

/** Weight each measured return by the capital actually exposed to it. */
export function combineReturns(parts: DynamicsExtras[]): DynamicsExtras {
  const known = parts.filter(p => p.gain != null && p.invested != null && p.invested > 0);
  const profits = parts.map(p => p.profit).filter((p): p is number => p != null);
  const profit = profits.length ? profits.reduce((s,n) => s+n, 0) : null;
  if (!known.length) return {profit, profitability:null};
  const label = known.length < parts.length ? "учтено " + known.length + " из " + parts.length : "за период";
  return periodReturn(profit, known.reduce((s,p) => s+p.gain!, 0), known.reduce((s,p) => s+p.invested!, 0), label);
}

const periodId = (period: string) => {
  const [name, year] = period.split(" ");
  const month = MONTH_SHORT_LABELS.indexOf(name as typeof MONTH_SHORT_LABELS[number]);
  return month >= 0 && /^\d{4}$/.test(year ?? "") ? year + "-" + String(month+1).padStart(2,"0") : "";
};

export function computeAssetDynamicsExtras(item: AssetItem, col: DynamicsColumn): DynamicsExtras {
  const labels = new Set(col.calendarMonths.map(m => m.id));
  const lastAllowed = new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Moscow",year:"numeric",month:"2-digit"}).format(new Date());
  const detail = loadAssetDetail(item.id, "fact");
  const payments = (detail?.profitRows ?? []).filter(row => labels.has(periodId(row.period)) && periodId(row.period) <= lastAllowed);
  const profit = payments.length ? payments.reduce((sum, row) => sum + row.fact, 0) : null;
  const records = (detail?.valueRows ?? []).filter(row =>
    row.granularity === "month" && periodId(row.period) && periodId(row.period) <= lastAllowed
    && [row.fact, row.contributionFact, row.growthFact].every(Number.isFinite)
    && (row.fact !== 0 || row.contributionFact !== 0 || row.growthFact !== 0)
  ).sort((a,b) => periodId(a.period).localeCompare(periodId(b.period)));
  const tracked = records.filter(row => labels.has(periodId(row.period)));
  if (!tracked.length) return {profit, profitability:null};
  const first = tracked[0], last = tracked[tracked.length-1];
  const before = records[records.indexOf(first)-1];
  const numberOfMonth = (label:string) => Number(label.slice(0,4))*12+Number(label.slice(-2));
  const consecutive = before && numberOfMonth(periodId(before.period)) + 1 === numberOfMonth(periodId(first.period));
  // A lone valuation establishes the first observation. An explicit contribution
  // or measured growth supplies an independently reconciled opening amount.
  const baselineOnly = !consecutive && first.contributionFact === 0 && first.growthFact === 0;
  const opening = consecutive ? before.fact : baselineOnly ? first.fact : first.fact-first.contributionFact-first.growthFact;
  if (opening < 0 || numberOfMonth(periodId(last.period))-numberOfMonth(periodId(first.period))+1 !== tracked.length)
    return {profit, profitability:null};
  const flows = baselineOnly ? tracked.slice(1) : tracked;
  const contributions = flows.reduce((s,r) => s+r.contributionFact,0);
  const paid = payments.filter(r => periodId(r.period) >= periodId(first.period)
    && periodId(r.period) <= periodId(last.period) && (!baselineOnly || r.period !== first.period))
    .reduce((s,r) => s+r.fact,0);
  const basis = opening + flows.reduce((s,r) => s+Math.max(r.contributionFact,0),0);
  return periodReturn(profit, last.fact-opening-contributions+paid, basis,
    baselineOnly ? "с первой оценки · "+first.period : "за период");
}

export function buildDynamicsExtrasGrid(
  categories: AssetCategory[],
  columns: DynamicsColumn[],
  rows: BuiltDynamicsRow[],
): Map<string, Map<string, DynamicsExtras>> {
  const grid = new Map<string, Map<string, DynamicsExtras>>();

  for (const row of rows) grid.set(row.id,new Map());
  for (const col of columns) {
    const all: DynamicsExtras[] = [];
    for (const cat of categories) {
      const parts = cat.items.map(item => {
        const metrics = computeAssetDynamicsExtras(item,col);
        grid.get(item.id)?.set(col.id,metrics);
        return metrics;
      });
      grid.get("cat-"+cat.id)?.set(col.id,combineReturns(parts));
      all.push(...parts);
    }
    grid.get("total")?.set(col.id,combineReturns(all));
    grid.get("invest-income")?.set(col.id,{profit:null,profitability:null});
  }
  return grid;
}

export function aggregateDynamicsExtras(
  items: AssetItem[],
  col: DynamicsColumn,
): DynamicsExtras {
  return combineReturns(items.map(item => computeAssetDynamicsExtras(item, col)));
}

export { calendarMonthId, MONTH_NAME_TO_INDEX };
