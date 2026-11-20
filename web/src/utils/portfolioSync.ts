import type { AssetCategory, PortfolioSummary } from "../types/asset";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import { calendarMonthId } from "./calendarMonths";
import type { SnapshotStore } from "./assetDynamicsSnapshots";

const MONTH_SHORT = [
  "Янв", "Фев", "Мар", "Апр", "Май", "Июн",
  "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек",
] as const;

export function currentMonthPeriodLabel(now = new Date()): string {
  return `${MONTH_SHORT[now.getMonth()]} ${now.getFullYear()}`;
}

/** Обновляет valueRub активов и пересчитывает суммы категорий */
export function applyAssetValuePatch(
  portfolio: PortfolioSummary,
  values: Record<string, number>,
): PortfolioSummary {
  if (Object.keys(values).length === 0) return portfolio;

  const categories = portfolio.categories.map((cat) => {
    const items = cat.items.map((item) => {
      const next = values[item.id];
      return next !== undefined ? { ...item, valueRub: next } : item;
    });
    const totalRub = items.reduce((s, i) => s + i.valueRub, 0);
    return { ...cat, items, totalRub };
  });
  const netWorthRub = categories.reduce((s, c) => s + c.totalRub, 0);
  return { ...portfolio, categories, netWorthRub };
}

/** Синхронизирует виджеты с ячейками динамики за текущий месяц */
export function syncPortfolioFromSnapshotPatch(
  portfolio: PortfolioSummary,
  patch: SnapshotStore,
  now = new Date(),
): PortfolioSummary {
  const currentId = calendarMonthId(now.getFullYear(), now.getMonth());
  const currentValues = patch[currentId];
  if (!currentValues) return portfolio;
  return applyAssetValuePatch(portfolio, currentValues);
}

/** Берёт факт/план стоимости за текущий месяц из таблицы актива */
export function valueRubFromPortfolioRows(
  valueRows: PortfolioValueRow[],
  now = new Date(),
): number | null {
  const label = currentMonthPeriodLabel(now);
  const row =
    valueRows.find((r) => r.period === label) ??
    valueRows.find((r) => r.period.toLowerCase() === label.toLowerCase());
  if (!row) return null;
  if (typeof row.fact === "number" && row.fact > 0) return row.fact;
  if (typeof row.plan === "number" && row.plan > 0) return row.plan;
  return null;
}

/** Подпись стоимостей активов — для пересчёта таблицы динамики */
export function portfolioItemValuesSignature(categories: AssetCategory[]): string {
  return categories
    .flatMap((c) => c.items.map((i) => `${i.id}:${i.valueRub}`))
    .join("|");
}

/** Виджет → таблица «Стоимость в портфеле» (текущий месяц) */
export function applyWidgetValueToPortfolioRows(
  rows: PortfolioValueRow[],
  valueRub: number,
  now = new Date(),
): PortfolioValueRow[] {
  const label = currentMonthPeriodLabel(now);
  let found = false;
  const next = rows.map((row) => {
    const match =
      row.period === label || row.period.toLowerCase() === label.toLowerCase();
    if (!match) return row;
    found = true;
    return { ...row, fact: valueRub, plan: valueRub };
  });
  if (found) return next;
  return [
    ...next,
    {
      period: label,
      granularity: "month" as const,
      plan: valueRub,
      fact: valueRub,
      growthPlan: 0,
      growthFact: 0,
      contributionPlan: 0,
      contributionFact: 0,
    },
  ];
}

/** Снимок динамики за текущий месяц для одного или нескольких активов */
export function snapshotPatchForAssetValues(
  values: Record<string, number>,
  now = new Date(),
): SnapshotStore {
  const monthId = calendarMonthId(now.getFullYear(), now.getMonth());
  return { [monthId]: { ...values } };
}
