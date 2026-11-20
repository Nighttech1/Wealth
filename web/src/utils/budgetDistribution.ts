import type { BudgetTableRow } from "../data/budget2025";
import { budgetPlanFact } from "../data/budget2025";

export interface BudgetDonutSlice {
  name: string;
  value: number;
  color: string;
}

const SLICE_COLORS = [
  "#22d3ee",
  "#4ade80",
  "#a78bfa",
  "#fbbf24",
  "#f472b6",
  "#34d399",
  "#fb923c",
  "#94a3b8",
  "#64748b",
  "#e879f9",
  "#fcd34d",
];

function colorForLabel(label: string, index: number): string {
  const fromTemplate = [...budgetPlanFact.income.slices, ...budgetPlanFact.expense.slices].find(
    (s) => s.name === label || label.includes(s.name) || s.name.includes(label.slice(0, 8)),
  );
  return fromTemplate?.color ?? SLICE_COLORS[index % SLICE_COLORS.length]!;
}

/** Сумма строк-потомков группы за месяц (если у группы нет своего значения) */
function groupMonthTotal(
  rows: BudgetTableRow[],
  groupIndex: number,
  monthIndex: number,
): number {
  const group = rows[groupIndex];
  const direct = group.months[monthIndex];
  if (typeof direct === "number" && direct > 0) return direct;

  let sum = 0;
  for (let i = groupIndex + 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.kind === "section") break;
    if (row.indent <= group.indent && row.kind === "group") break;
    if (row.kind === "line" || row.kind === "group") {
      const v = row.months[monthIndex];
      if (typeof v === "number" && v > 0) sum += v;
    }
  }
  return sum;
}

/** Прямые дочерние строки section (line или group на indent+1) */
export function* iterSectionDirectChildren(
  rows: BudgetTableRow[],
  sectionIdx: number,
): Generator<{ row: BudgetTableRow; index: number }> {
  const section = rows[sectionIdx]!;
  const targetIndent = section.indent + 1;
  for (let i = sectionIdx + 1; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.kind === "section") break;
    if (row.indent === targetIndent && (row.kind === "line" || row.kind === "group")) {
      yield { row, index: i };
    }
  }
}

/** Срезы по группам строк бюджета (расходы или доходы) за выбранный месяц */
export function buildBudgetGroupSlices(
  rows: BudgetTableRow[],
  monthIndex: number,
  sectionId: "income" | "expenses",
): BudgetDonutSlice[] {
  const sectionIdx = rows.findIndex((r) => r.id === sectionId);
  if (sectionIdx < 0) return [];

  const slices: BudgetDonutSlice[] = [];
  let colorIdx = 0;

  for (const { row, index } of iterSectionDirectChildren(rows, sectionIdx)) {
    const value =
      row.kind === "group"
        ? groupMonthTotal(rows, index, monthIndex)
        : (row.months[monthIndex] ?? 0);
    if (value > 0) {
      slices.push({
        name: row.label,
        value,
        color: colorForLabel(row.label, colorIdx++),
      });
    }
  }

  return slices;
}

/** Распределение расходов текущего месяца для доната справа от Cash Flow */
export function buildBudgetExpenseDistribution(
  rows: BudgetTableRow[],
  monthIndex: number,
): BudgetDonutSlice[] {
  return buildBudgetGroupSlices(rows, monthIndex, "expenses");
}
