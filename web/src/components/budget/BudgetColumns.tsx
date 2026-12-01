import { useTableColumns } from "../ui/useTableColumns";

export function useBudgetColumns() {
  const compact = window.matchMedia("(max-width: 639px)").matches;
  return useTableColumns("wealth-budget-column-widths", key =>
    key === "Статья" ? (compact ? 145 : 235) : key === "Факт" ? (compact ? 130 : 205) : 100);
}
