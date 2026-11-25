import { Wallet } from "lucide-react";
import type { AssetCategory } from "../../types/asset";
import type { Balance } from "./BankBalances";

export const classes: Record<string, [string, string]> = {
  cards: ["Деньги на картах", "#38bdf8"],
  shares: ["Акции", "#4ade80"], bonds: ["Облигации", "#a78bfa"],
  funds: ["Паи фондов", "#fbbf24"], currency: ["Деньги у брокера", "#22d3ee"],
  futures: ["Фьючерсы", "#fb7185"], options: ["Опционы", "#fb923c"],
  structured: ["Структурные продукты", "#818cf8"],
  metals: ["Драгоценные металлы", "#eab308"],
  remainder: ["Инвестиции без разбивки", "#94a3b8"],
};

export function automaticCategories(sources: Balance[]): AssetCategory[] {
  const groups = new Map<string, AssetCategory>();
  function add(key: string, source: Balance, kopecks: number) {
    const [title, color] = classes[key]!;
    const group: AssetCategory = groups.get(key) ?? { id: "auto-" + key, title, color, totalRub: 0, items: [] };
    group.items.push({id: source.id + "/" + key, name: source.name, valueRub: kopecks / 100, icon: Wallet, metric: ""});
    group.totalRub = (Math.round(group.totalRub * 100) + kopecks) / 100;
    groups.set(key, group);
  }
  for (const source of sources) {
    const total = Math.round(Number(source.amount) * 100);
    if (source.origin !== "broker") {
      add("cards", source, total);
      continue;
    }
    let classified = 0;
    for (const [key, raw] of Object.entries(source.asset_classes ?? {})) {
      const value = Math.round(Number(raw) * 100);
      if (!Object.prototype.hasOwnProperty.call(classes, key) || !Number.isFinite(value) || value === 0) continue;
      classified += value;
      add(key, source, value);
    }
    if (total !== classified) add("remainder", source, total - classified);
  }
  return Array.from(groups.values());
}

