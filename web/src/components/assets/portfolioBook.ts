import { cashQuote } from "./currencyPerformance";
import { Wallet } from "lucide-react";
import type { AssetCategory, AssetItem } from "../../types/asset";
import { classes } from "./AutomaticCategories";
import { kindOf } from "./allocationByAssetType";
import type { AnnualPayouts, BondProjection, Balance, Position } from "./BankBalances";

export type Holding = AssetItem & { bondProjection?:BondProjection; cashUnit?: string; annualPayouts?:AnnualPayouts; averagePrice?:string; accrued?:string; priceGain?:string; gainPercent?:string; quantity?: string; price?: string | null; currency?: string | null; unpriced?: boolean };
export type BookPortfolio = Omit<AssetCategory,"items"> & {
  items: Holding[];
  source?: Balance;
  allocationTotals?: Map<string, number>;
};
const classKey: Record<string, string> = {
  share:"shares", bond:"bonds", etf:"funds", future:"futures", futures:"futures",
  metal:"metals", option:"options", sp:"structured", structured_product:"structured",
};
const cents = (n: number) => Math.round(n * 100);
const cashKind = "Деньги";
const debtKind = "Задолженность по счёту";

function label(position: Position, kind: string) {
  const ticker = position.ticker?.trim();
  const name = position.name?.trim();
  if (name && ticker) return name + " · " + ticker.slice(-4);
  if (name) return name;
  // Older snapshots used the instrument field for tickers, FIGIs and UIDs alike.
  return ticker ? kind + " · " + ticker.slice(-4) : kind + " · название уточняется";
}

function bankPortfolio(source: Balance, rates: Record<string, number>, reportingCurrency: string): BookPortfolio {
  const totalRub = Number(source.amount);
  const base = {source, id:source.id, title:source.name, observed:source.observed_at, color:"#38bdf8", totalRub};
  const item = {metric:"", icon:Wallet};
  if (source.origin !== "broker") {
    // Bank SMS sources supply confirmed RUB card balances but no FX acquisition ledger.
    const position: Position = {kind:"available_cash", instrument:"RUB", quantity:String(totalRub), price:"1", currency:"rub"};
    return {...base, items:[{...item, id:source.id, name:source.name, assetKind:totalRub < 0 ? debtKind : cashKind,
      valueRub:totalRub, quantity:position.quantity, ...cashQuote(position, rates, reportingCurrency)}]};
  }
  const items: Holding[] = [];
  const totals = new Map<string, number>();
  for (const [index, position] of (source.positions ?? []).entries()) {
    const type = position.kind.toLowerCase();
    if (type === "currency" || !Number(position.quantity)) continue;
    const cash = type === "available_cash";
    const kind = cash ? (Number(position.quantity) < 0 ? debtKind : cashKind) :
      classes[classKey[type]]?.[0] ?? "Прочие инструменты";
    const quoteCode = position.currency?.toUpperCase();
    const rate = quoteCode ? rates[quoteCode] : undefined;
    let rub = NaN;
    if (cash && position.instrument && rates[position.instrument.toUpperCase()] > 0) {
      rub = Number(position.quantity) * rates[position.instrument.toUpperCase()];
    } else if (position.valueRub != null) {
      rub = Number(position.valueRub);
    } else if (position.price != null && rate) {
      rub = Number(position.quantity) * (Number(position.price) + Number(position.accrued ?? 0)) * rate;
    }
    const priced = Number.isFinite(rub);
    const id = position.uid || position.figi || position.instrument || String(index);
    const name = cash ? (position.instrument ?? "Валюта") + " · " + source.name : label(position,kind);
    items.push({...item,id:source.id+"/"+id,name,assetKind:kind,valueRub:priced ? cents(rub)/100 : 0,
      bondProjection:position.bondProjection, annualPayouts:position.annualPayouts, averagePrice:position.averagePrice,accrued:position.accrued,priceGain:position.priceGain,gainPercent:position.gainPercent,unpriced:!priced,quantity:position.quantity,price:position.price,currency:position.currency,
      ...(cash ? cashQuote(position, rates, reportingCurrency) : {})});
    totals.set(kind, (totals.get(kind) ?? 0) + (priced ? cents(rub) : 0));
  }
  // Class valuations may include coupons, FX and blocked amounts. A valuation is not a holding.
  for (const [key, raw] of Object.entries(source.asset_classes ?? {})) {
    if (key === "currency" || !classes[key] || !Number.isFinite(Number(raw))) continue;
    if (Number(raw) || totals.has(classes[key][0])) totals.set(classes[key][0], cents(Number(raw)));
  }
  return {...base, items, allocationTotals:totals};
}

export function portfolioBook(valued: AssetCategory[], linked: Map<string, Balance>, separate: Balance[], rates: Record<string, number> = { RUB: 1 }, reportingCurrency = "RUB"): BookPortfolio[] {
  const book = [...linked.values(), ...separate].map(source => bankPortfolio(source, rates, reportingCurrency));
  for (const c of valued) {
    const independent = c.items.filter(i => !linked.has(i.id));
    if (c.items.length && !independent.length) continue;
    if (!c.items.length && !c.totalRub && book.some(b=>b.title===c.title || b.id===c.id)) continue;
    const positions: AssetItem[] = !independent.length && c.totalRub ? [{id:c.id, name:c.title, valueRub:c.totalRub, metric:"", icon:Wallet}] : independent;
    const categoryKind = / и |[,/+]/i.test(c.title) ? undefined : kindOf(c.title);
    const items = positions.map(i => ({...i, assetKind:kindOf(i.assetKind ?? "")?.[0] ?? kindOf(i.name)?.[0] ?? (categoryKind?.[0] === cashKind ? undefined : categoryKind?.[0]) ?? "Вид не определён"}));
    book.push({...c,items,totalRub:items.reduce((sum,i)=>sum+cents(i.valueRub),0)/100});
  }
  return book;
}

export function bookAllocation(book: BookPortfolio[]): AssetCategory[] {
  const groups = new Map<string, AssetCategory>();
  for (const portfolio of book) {
    const totals = new Map<string, number>();
    const positions = new Map<string, AssetItem[]>();
    for (const item of portfolio.items) {
      const kind = item.assetKind!;
      const list = positions.get(kind) ?? [];
      list.push(item);
      positions.set(kind, list);
      totals.set(kind, (totals.get(kind) ?? 0) + cents(item.valueRub));
    }
    for (const [title, amount] of portfolio.allocationTotals ?? totals) {
      const group: AssetCategory = groups.get(title) ?? {id:title,title,color:kindOf(title)?.[1] ?? "#94a3b8",totalRub:0,items:[]};
      group.totalRub = (cents(group.totalRub) + amount) / 100;
      group.items.push(...(positions.get(title) ?? []).map(i=>({...i,id:portfolio.id + "/" + i.id})));
      groups.set(title,group);
    }
  }
  return [...groups.values()].sort((a,b)=>b.totalRub-a.totalRub);
}
