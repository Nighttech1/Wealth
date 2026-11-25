import { Wallet } from "lucide-react";
import type { AssetCategory, AssetItem } from "../../types/asset";
import { classes } from "./AutomaticCategories";
import { kindOf } from "./allocationByAssetType";
import type { Balance } from "./BankBalances";

export type Holding = AssetItem & { quantity?: string; price?: string | null; currency?: string | null; unpriced?: boolean };
export type BookPortfolio = Omit<AssetCategory,"items"> & { observed?: string; items: Holding[] };
const classKey: Record<string, string> = {share:"shares", bond:"bonds", etf:"funds", currency:"currency", futures:"futures", option:"options", structured_product:"structured"};
const cents = (n: number) => Math.round(n * 100);

function bankPortfolio(source: Balance): BookPortfolio {
  const items: Holding[] = [];
  const amount = Number(source.amount);
  const totals = new Map<string, number>();
  function add(id: string, name: string, key: string, value: number, fields: Partial<Holding> = {}) {
    const kind = ["currency", "cards"].includes(key) ? "Деньги" : classes[key]?.[0] ?? "Прочие инструменты";
    items.push({id:source.id + "/" + id, name, assetKind:kind, valueRub:value / 100, icon:Wallet, metric:"", ...fields});
    totals.set(key, (totals.get(key) ?? 0) + value);
  }
  if (source.origin !== "broker") add("cards", source.name, "cards", cents(amount));
  else {
    for (const [index, position] of (source.positions ?? []).entries()) {
      const key = classKey[position.kind.toLowerCase()] ?? "remainder";
      const rub = position.price != null && position.currency?.toLowerCase() === "rub";
      add(position.uid || position.figi || position.instrument || String(index), position.instrument || position.kind, key,
        rub ? cents(Number(position.quantity) * Number(position.price)) : 0, {...position, unpriced:!rub});
    }
    for (const [key, raw] of Object.entries(source.asset_classes ?? {})) {
      const delta = cents(Number(raw)) - (totals.get(key) ?? 0);
      if (delta) add("class-" + key, totals.has(key) ? "Разница с оценкой брокера" : source.name, key, delta);
    }
    const remainder = cents(amount) - [...totals.values()].reduce((sum,v)=>sum+v,0);
    if (remainder) add("remainder", "Остаток по отчёту брокера", "remainder", remainder);
  }
  return { id:source.id, title:source.name, observed:source.observed_at, color:"#38bdf8", totalRub:amount, items };
}

export function portfolioBook(valued: AssetCategory[], linked: Map<string, Balance>, separate: Balance[]): BookPortfolio[] {
  const book = [...linked.values(), ...separate].map(bankPortfolio);
  for (const c of valued) {
    const independent = c.items.filter(i => !linked.has(i.id));
    if (c.items.length && !independent.length) continue;
    if (!c.items.length && !c.totalRub && book.some(b=>b.title===c.title || b.id===c.id)) continue;
    const positions: AssetItem[] = !independent.length && c.totalRub ? [{id:c.id, name:c.title, valueRub:c.totalRub, metric:"", icon:Wallet}] : independent;
    const categoryKind = / и |[,/+]/i.test(c.title) ? undefined : kindOf(c.title);
    const items = positions.map(i => ({...i, assetKind:kindOf(i.assetKind ?? "")?.[0] ?? kindOf(i.name)?.[0] ?? categoryKind?.[0] ?? "Вид не определён"}));
    book.push({...c,items,totalRub:items.reduce((sum,i)=>sum+cents(i.valueRub),0)/100});
  }
  return book;
}

export function bookAllocation(book: BookPortfolio[]): AssetCategory[] {
  const groups = new Map<string, AssetCategory>();
  for (const p of book) for (const i of p.items) {
    const title = i.assetKind!;
    const group: AssetCategory = groups.get(title) ?? {id:title,title,color:kindOf(title)?.[1] ?? "#94a3b8",totalRub:0,items:[]};
    group.totalRub = (cents(group.totalRub) + cents(i.valueRub)) / 100;
    group.items.push({...i,id:p.id + "/" + i.id});
    groups.set(title,group);
  }
  return [...groups.values()].sort((a,b)=>b.totalRub-a.totalRub);
}
