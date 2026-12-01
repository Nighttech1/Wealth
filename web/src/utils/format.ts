const budgetRubles = new Intl.NumberFormat("ru-RU", {
  style:"currency", currency:"RUB", minimumFractionDigits:0, maximumFractionDigits:2,
});
export const formatBudgetRub = (value:number) => budgetRubles.format(value);

export function formatRub(value: number): string {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatCompact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)} млн`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)} тыс`;
  return String(value);
}

export function percentOf(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

const axisNumbers = new Intl.NumberFormat("ru-RU", {
  notation: "compact",
  maximumFractionDigits: 2,
});

export function formatAxisTick(value: number | null): string {
  return value == null ? "—" : axisNumbers.format(value);
}
