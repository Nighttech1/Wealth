import { parseYearFromPeriod } from "./periodYear";

export interface IndexedRow<T> {
  row: T;
  index: number;
}

export interface YearRowGroup<T> {
  year: number;
  items: IndexedRow<T>[];
}

/** Группировка строк таблицы по календарному году (порядок строк сохраняется) */
export function groupRowsByYear<T extends { period: string }>(
  rows: T[],
): YearRowGroup<T>[] {
  const order: number[] = [];
  const map = new Map<number, IndexedRow<T>[]>();

  rows.forEach((row, index) => {
    const year = parseYearFromPeriod(row.period) ?? new Date().getFullYear();
    if (!map.has(year)) {
      map.set(year, []);
      order.push(year);
    }
    map.get(year)!.push({ row, index });
  });

  return order.map((year) => ({ year, items: map.get(year)! }));
}

export function toggleYearInSet(years: Set<number>, year: number): Set<number> {
  const next = new Set(years);
  if (next.has(year)) next.delete(year);
  else next.add(year);
  return next;
}
