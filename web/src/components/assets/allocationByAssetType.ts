import { Wallet } from "lucide-react";
import type { AssetCategory, AssetItem } from "../../types/asset";
import type { Balance } from "./BankBalances";
import { automaticCategories } from "./AutomaticCategories";

const kinds: [string, string, RegExp][] = [
  ["Фьючерсы", "#fb7185", /фьючерс/],
  ["Опционы", "#fb923c", /опцион/],
  ["Структурные продукты", "#818cf8", /структурн/],
  ["Вклады", "#60a5fa", /вклад|депозит/],
  ["Криптовалюта", "#f59e0b", /крипт|биткоин|bitcoin/],
  ["Акции", "#4ade80", /акци[ияйю]/],
  ["Облигации", "#a78bfa", /облигаци|^офз/],
  ["Паи фондов", "#fbbf24", /фонд[ыа]?($| )|з?пиф|reit|etf/],
  ["Деньги", "#38bdf8", /наличн|валют|деньги|денежн|^сч[её]т[аы]?$|^карта/],
  ["Автомобили", "#fb7185", /^(машин[аы]|авто(мобил[ьи])?)( |$)/],
  ["Яхты", "#22d3ee", /^(яхт[аы]|катер)/],
  ["Недвижимость", "#c084fc", /квартир|апартамент|земельн|недвижимость|гараж/],
  ["Драгоценные металлы", "#eab308", /драгметалл|золото|серебро/],
  ["Краудлендинг", "#2dd4bf", /краудлендинг/],
  ["Бизнес", "#818cf8", /бизнес|доля в|^проект /],
];

export const manualAssetKinds = kinds.map(([name]) => name);

export function kindOf(label: string) {
  return kinds.find(([, , pattern]) => pattern.test(label.trim().toLocaleLowerCase("ru")));
}

export function allocationByAssetType(valued: AssetCategory[], linked: Map<string, Balance>, separate: Balance[]) {
  const groups = new Map<string, AssetCategory>();
  function add(title: string, color: string, item: AssetItem) {
    const group = groups.get(title) ?? { id: title, title, color, items: [] as AssetItem[], totalRub: 0 };
    group.items.push(item);
    group.totalRub = (Math.round(group.totalRub * 100) + Math.round(item.valueRub * 100)) / 100;
    groups.set(title, group);
  }
  for (const category of automaticCategories([...linked.values(), ...separate])) {
    const cash = category.id === "auto-cards" || category.id === "auto-currency";
    for (const item of category.items) add(cash ? "Деньги" : category.title, cash ? "#38bdf8" : category.color, item);
  }
  for (const category of valued) {
    // Only an unambiguous type can describe every position of a manual portfolio.
    const categoryKind = / и |[,/+]/i.test(category.title) ? undefined : kindOf(category.title);
    const positions = category.items.length ? category.items : category.totalRub ? [{
      id: category.id, name: category.title, valueRub: category.totalRub, metric: "", icon: Wallet,
    }] : [];
    for (const item of positions) {
      if (linked.has(item.id)) continue;
      const kind = kinds.find(([name]) => name === item.assetKind) ?? (category.items.length ? kindOf(item.name) : undefined) ?? categoryKind;
      add(kind?.[0] ?? "Без указанного вида", kind?.[1] ?? "#94a3b8", { ...item, id: category.id + "/" + item.id });
    }
  }
  return [...groups.values()].sort((a, b) => b.totalRub - a.totalRub);
}
