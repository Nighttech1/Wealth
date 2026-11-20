import {
  Banknote,
  Bitcoin,
  Briefcase,
  Coins,
  LineChart,
  TrendingUp,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DONUT_COLORS, INVESTMENT_CATEGORIES } from "./investmentsCsv";
import type { AssetCategory, PortfolioSummary } from "../types/asset";

function slugCategory(type: string): string {
  return type
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 32);
}

const ITEMS_BY_TYPE: Record<string, { name: string; share: number; icon: LucideIcon }[]> = {
  Акции: [
    { name: "Роснефть", share: 0.28, icon: TrendingUp },
    { name: "Сбер", share: 0.32, icon: Briefcase },
    { name: "ИКС 5", share: 0.2, icon: LineChart },
    { name: "ТМК", share: 0.2, icon: TrendingUp },
  ],
  Облигации: [
    { name: "Брусника 002Р-04", share: 0.25, icon: Briefcase },
    { name: "ГК Самолёт БО-П18", share: 0.25, icon: Briefcase },
    { name: "Газпром капитал 7", share: 0.25, icon: Briefcase },
    { name: "АФК Система 001Р-30", share: 0.25, icon: Briefcase },
  ],
  "Фондовый рынок (прочее)": [{ name: "Прочие инструменты", share: 1, icon: LineChart }],
  "Валюта и вклады": [
    { name: "Валютный вклад USD", share: 0.55, icon: Coins },
    { name: "Рублёвый вклад", share: 0.45, icon: Banknote },
  ],
  Криптовалюта: [],
};

function buildCategory(row: (typeof INVESTMENT_CATEGORIES)[number]): AssetCategory {
  const id = slugCategory(row.type);
  const templates = ITEMS_BY_TYPE[row.type] ?? [];
  const items =
    templates.length === 0
      ? []
      : templates.map((t, i) => {
          const valueRub = Math.round(row.amountRub * t.share);
          return {
            id: `${id}_${i}`,
            name: t.name,
            valueRub,
            metric: `${row.yearsProfitabilityPercent.toFixed(1)}% год.`,
            icon: t.icon,
          };
        });

  if (items.length > 0) {
    const sum = items.reduce((s, i) => s + i.valueRub, 0);
    const diff = row.amountRub - sum;
    if (diff !== 0) items[0]!.valueRub += diff;
  }

  return {
    id,
    title: row.type,
    totalRub: row.amountRub,
    color: DONUT_COLORS[row.type] ?? "#64748b",
    items,
  };
}

export const mockMarketPortfolio: PortfolioSummary = {
  netWorthRub: INVESTMENT_CATEGORIES.reduce((s, c) => s + c.amountRub, 0),
  changePercent: 5.59,
  currency: "RUB",
  categories: INVESTMENT_CATEGORIES.filter((c) => c.amountRub > 0).map(buildCategory),
};

/** Иконка для новых позиций финансового рынка */
export function iconForMarketItem(id: string): LucideIcon {
  if (/crypto|крип/i.test(id)) return Bitcoin;
  if (/bond|облиг/i.test(id)) return Briefcase;
  if (/fx|валют/i.test(id)) return Coins;
  return LineChart;
}
