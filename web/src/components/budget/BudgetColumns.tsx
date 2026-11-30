import { useTableColumns } from "../ui/useTableColumns";

export function useBudgetColumns() {
  return useTableColumns("wealth-budget-column-widths", key =>
    key === "Статья" ? 235 : key === "Факт" ? 205 : 100);
}
