import type { BudgetTableRow } from "../data/budget2025";
import { recalculateBudgetRollups } from "./budgetRollups";

const M = 12;

function cloneRows(rows: BudgetTableRow[]): BudgetTableRow[] {
  return rows.map((r) => ({ ...r, months: [...r.months] }));
}

function seededRand(seed: string): () => number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (Math.imul(31, h) + seed.charCodeAt(i)) >>> 0;
  return () => {
    h = (Math.imul(1664525, h) + 1013904223) >>> 0;
    return h / 0xffffffff;
  };
}

function findGroupEnd(rows: BudgetTableRow[], startIdx: number): number {
  const startIndent = rows[startIdx]!.indent;
  for (let j = startIdx + 1; j < rows.length; j++) {
    const row = rows[j]!;
    if ((row.kind === "group" || row.kind === "section") && row.indent <= startIndent) return j;
  }
  return rows.length;
}

function distributeTotal(
  total: number,
  count: number,
  rand: () => number,
): number[] {
  if (count <= 0) return [];
  if (total <= 0) return Array(count).fill(0);
  const weights = Array.from({ length: count }, () => rand() + 0.05);
  const wSum = weights.reduce((s, w) => s + w, 0);
  const raw = weights.map((w) => Math.floor((total * w) / wSum));
  let diff = total - raw.reduce((s, v) => s + v, 0);
  let i = 0;
  while (diff > 0 && count > 0) {
    raw[i % count]! += 1;
    diff -= 1;
    i += 1;
  }
  return raw;
}

function lineIndicesUnderGroup(rows: BudgetTableRow[], groupIdx: number): number[] {
  const end = findGroupEnd(rows, groupIdx);
  const out: number[] = [];
  for (let i = groupIdx + 1; i < end; i++) {
    if (rows[i]!.kind === "line") out.push(i);
  }
  return out;
}

function sectionLineIndices(rows: BudgetTableRow[], sectionId: string): number[] {
  const secIdx = rows.findIndex((r) => r.id === sectionId);
  if (secIdx < 0) return [];
  const end = rows.findIndex(
    (r, i) => i > secIdx && r.kind === "section" && r.indent === rows[secIdx]!.indent,
  );
  const stop = end < 0 ? rows.length : end;
  const out: number[] = [];
  for (let i = secIdx + 1; i < stop; i++) {
    if (rows[i]!.kind === "line") out.push(i);
  }
  return out;
}

function linesAllNull(rows: BudgetTableRow[]): boolean {
  return rows
    .filter((r) => r.kind === "line")
    .every((r) => r.months.every((v) => v === null));
}

/** Заполняет строки line из групп или случайными суммами (доход ≤150к, расход ≤130к) */
export function populateBudgetLineRows(rows: BudgetTableRow[], year = 2025): BudgetTableRow[] {
  const next = cloneRows(rows);
  const rand = seededRand(`budget-seed-${year}`);

  for (let gi = 0; gi < next.length; gi++) {
    const group = next[gi]!;
    if (group.kind !== "group") continue;
    const lineIdxs = lineIndicesUnderGroup(next, gi);
    if (lineIdxs.length === 0) continue;

    for (let m = 0; m < M; m++) {
      const groupVal = group.months[m];
      const hasLineData = lineIdxs.some((li) => next[li]!.months[m] !== null);

      if (hasLineData) continue;

      if (typeof groupVal === "number" && groupVal > 0) {
        const parts = distributeTotal(groupVal, lineIdxs.length, rand);
        lineIdxs.forEach((li, idx) => {
          next[li]!.months[m] = parts[idx]!;
        });
      }
    }
  }

  if (linesAllNull(next)) {
    const incomeLines = sectionLineIndices(next, "income");
    const expenseLines = sectionLineIndices(next, "expenses");

    for (let m = 0; m < M; m++) {
      const incomeTotal = Math.round(60_000 + rand() * 90_000);
      const expenseTotal = Math.round(50_000 + rand() * 80_000);
      distributeTotal(incomeTotal, incomeLines.length, rand).forEach((v, i) => {
        next[incomeLines[i]!]!.months[m] = v;
      });
      distributeTotal(expenseTotal, expenseLines.length, rand).forEach((v, i) => {
        next[expenseLines[i]!]!.months[m] = v;
      });
    }
  }

  for (const sectionId of ["income", "expenses"] as const) {
    const secIdx = next.findIndex((r) => r.id === sectionId);
    if (secIdx < 0) continue;
    const lineIdxs = sectionLineIndices(next, sectionId);
    if (lineIdxs.length === 0) continue;

    for (let m = 0; m < M; m++) {
      const secVal = next[secIdx]!.months[m];
      if (typeof secVal !== "number" || secVal <= 0) continue;
      const lineSum = lineIdxs.reduce((s, li) => s + (next[li]!.months[m] ?? 0), 0);
      if (lineSum >= secVal) continue;
      const parts = distributeTotal(secVal - lineSum, lineIdxs.length, rand);
      lineIdxs.forEach((li, idx) => {
        next[li]!.months[m] = (next[li]!.months[m] ?? 0) + parts[idx]!;
      });
    }
  }

  return recalculateBudgetRollups(next);
}

export function isBudgetLinesEmpty(rows: BudgetTableRow[]): boolean {
  return linesAllNull(rows);
}
