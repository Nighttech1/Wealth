import { BUDGET_MONTHS, type BudgetTableRow } from "../data/budget2025";

const MONTH_ALIASES: Record<string, number> = {
  февраля: 0,
  февраль: 0,
  feb: 0,
  января: 11,
  марта: 1,
  апреля: 2,
  мая: 3,
  июня: 4,
  июля: 5,
  августа: 6,
  сентября: 7,
  октября: 8,
  ноября: 9,
  декабря: 10,
  март: 1,
  апрель: 2,
  май: 3,
  июнь: 4,
  июль: 5,
  август: 6,
  сентябрь: 7,
  октябрь: 8,
  ноябрь: 9,
  декабрь: 10,
  январь: 11,
};

function findMonthInFragment(fragment: string): number | null {
  const lower = fragment.toLowerCase();
  const entries = Object.entries(MONTH_ALIASES).sort((a, b) => b[0].length - a[0].length);
  for (const [name, idx] of entries) {
    if (lower.includes(name)) return idx;
  }
  for (let i = 0; i < BUDGET_MONTHS.length; i++) {
    if (lower.includes(BUDGET_MONTHS[i]!.toLowerCase())) return i;
  }
  return null;
}

export function parseMonthIndex(text: string): number | null {
  return findMonthInFragment(text);
}

/** «скопируй значения мая в август» → { from: 3, to: 6 } */
export function parseCopyMonthPair(text: string): { from: number; to: number } | null {
  const lower = text.toLowerCase();
  if (!/скопир|копир|перенес|перенести|дублир/i.test(lower)) return null;

  let from: number | null = null;
  let to: number | null = null;

  const valueSrc = lower.match(/значени[яй]\s+([^,\n]+?)(?:\s+\d{4})?/i);
  if (valueSrc) from = findMonthInFragment(valueSrc[1]!);

  const cellTarget =
    lower.match(/(?:ячейки?|столбец|колонк[ау])\s+([^,\n]+?)(?:\s+\d{4})?/i) ??
    lower.match(/\bв(?:о?\s+)?(?:все\s+)?(?:ячейки?\s+)?([^,\n]+?)(?:\s+\d{4})/i);
  if (cellTarget) to = findMonthInFragment(cellTarget[1]!);

  const positions: { idx: number; pos: number }[] = [];
  const entries = Object.entries(MONTH_ALIASES).sort((a, b) => b[0].length - a[0].length);
  for (const [name, idx] of entries) {
    const pos = lower.indexOf(name);
    if (pos >= 0) positions.push({ idx, pos });
  }
  for (let i = 0; i < BUDGET_MONTHS.length; i++) {
    const name = BUDGET_MONTHS[i]!.toLowerCase();
    const pos = lower.indexOf(name);
    if (pos >= 0) positions.push({ idx: i, pos });
  }
  positions.sort((a, b) => a.pos - b.pos);

  if (from === null || to === null) {
    const valuePos = lower.indexOf("значени");
    if (valuePos >= 0) {
      const before = positions.filter((p) => p.pos < valuePos);
      const after = positions.filter((p) => p.pos > valuePos);
      if (to === null && before.length > 0) to = before[before.length - 1]!.idx;
      if (from === null && after.length > 0) from = after[0]!.idx;
    }
  }

  if (from === null || to === null) {
    const uniqueOrdered: number[] = [];
    for (const p of positions) {
      if (!uniqueOrdered.includes(p.idx)) uniqueOrdered.push(p.idx);
    }
    if (from === null && uniqueOrdered.length >= 1) from = uniqueOrdered[0]!;
    if (to === null && uniqueOrdered.length >= 2) to = uniqueOrdered[uniqueOrdered.length - 1]!;
  }

  if (from === null || to === null || from === to) return null;
  return { from, to };
}

export function buildBudgetMonthCopyPatch(
  rows: BudgetTableRow[],
  fromIndex: number,
  toIndex: number,
): BudgetTableRow[] {
  return rows
    .filter((r) => r.kind === "line")
    .map((row) => {
      const months = [...row.months];
      months[toIndex] = months[fromIndex] ?? null;
      return { ...row, months };
    });
}
