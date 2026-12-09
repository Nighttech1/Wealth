import { useValuation } from "../../context/ValuationContext";
import { useState } from "react";
import { useBalances } from "../../context/DashboardDataContext";
export { useBalances };
import { usePortfolio } from "../../context/PortfolioContext";
import type { AssetCategory } from "../../types/asset";
import { useAssetList } from "./AssetListTools";

export type AnnualPayouts = { policy?:string; trailingComplete?:boolean; asOf: string; amounts: Record<string, string>; calendarYear?: { complete: boolean; payments: { day: string; amounts: Record<string, string> }[] } };
export type BondProjection = {
  asOf: string;
  yearEnd?: {through:string; principal:{day:string;amount:string}[]|null;
    coupons:{payments:{day:string;amount:string}[];accruedAtEnd:string|null}|null};
  nominal?: string | null;
  currency?: string | null;
  maturity?: string;
  offer?: string;
  reason?: string;
  terms: {currency:string; maturity:string; horizon?:"maturity"|"offer";
    payments:{day:string;amount:string;kind?:"coupon"|"principal"|"offer"}[]} | null;
};
export type Position={quoteAt?:string;quoteStatus?:"current"|"stale"|"unknown";bondProjection?:BondProjection;cashUnitCosts?:Record<string,string>;annualPayouts?:AnnualPayouts;averagePrice?:string;accrued?:string;priceGain?:string;gainPercent?:string;name?:string|null;ticker?:string|null;valueRub?:string;figi?:string;uid?:string;instrument:string|null;kind:string;quantity:string;price:string|null;currency:string|null};
export type Payout = {day?:string; kind?:string; month:string; instrument_key:string|null; ticker:string; currency:string|null; amount:number|string|null};
export type MonthEnd = {observed_at?:string; amount:number|string; positions:Position[]|null};
export type Trade = Omit<Payout,"amount"> & {purchases:number|string; proceeds:number|string};
export type RoiFlow = Pick<Payout,"ticker"|"instrument_key"|"amount"|"currency"> & {
  at:string; operation_type?:string; operation_id?:string; instrument_name?:string; instrument_kind?:string;
  quantity?:string|number|null; execution_price?:string|number; execution_currency?:string; transfer_value?:string|number|null; transfer_currency?:string|null; amount_rub?:number|string|null; fx_unit?:string|null; fx_quantity?:string|number|null; kind:"payout"|"buy"|"sell"|"fee"|"deposit"|"withdrawal"|"transfer"|"cash_transfer"|"cash";
};
export type BudgetCash = {income?:number|string|null; expense?:number|string|null; deposit?:number|string|null; withdrawal?:number|string|null};
export type Balance = { value_history?:Record<string,number|string|null>; fx_by_day?:Record<string,Record<string,number>>; last_operation_at?:string|null; budget_cash?:Record<string,BudgetCash>; position_starts?:Record<string,(Position & {observed_at:string})[]>; roi_complete?:boolean; roi_since?:string; roi_flows?:RoiFlow[]; month_starts?:Record<string,MonthEnd>; trades?:Trade[]; income_since?:string|null; payouts?:Payout[]; month_ends?:Record<string,MonthEnd>; asset_classes?:Record<string,string>; purpose?:"mortgage"|"car"|null; positions?:Position[]; id:string; name:string; amount:number|string; origin:string; observed_at:string; asset_id:string|null; account_type:string|null };
const endpoint = "/api/v1/director/tinvest/";
export const normalize=(s:string)=>s.toLocaleLowerCase("ru").replace(/ё/g,"е").replace(/[^а-яa-z0-9]/g,"");
export function resolveBalances(items:Balance[], categories:AssetCategory[], confirmed:string[]=[]) {
  const manual=categories.flatMap(c=>c.items);
  const used=new Set(items.flatMap(s=>s.asset_id && manual.some(i=>i.id===s.asset_id) ? [s.asset_id] : []));
  const linked=new Map<string,Balance>();
  const separate:Balance[]=[];
  for(const source of items) {
    if(source.asset_id==="@skip") continue;
    let id=source.asset_id;
    if(!id) {
      const name=normalize(source.name);
      const isIis=source.origin==="broker" && (source.account_type==="ACCOUNT_TYPE_TINKOFF_IIS" || /(?:^|[^а-я])иис(?:$|[^а-я])/i.test(source.name));
      const singleIis=items.filter(s=>s.origin==="broker" && (s.account_type==="ACCOUNT_TYPE_TINKOFF_IIS" || /(?:^|[^а-я])иис(?:$|[^а-я])/i.test(s.name))).length===1;
      const matches=manual.filter(i=>!used.has(i.id) && (normalize(i.name)===name ||
        (isIis && singleIis && /(?:^|[^а-я])иис(?:$|[^а-я])/i.test(i.name))));
      if(matches.length===1 && items.filter(s=>normalize(s.name)===name).length===1) id=matches[0].id;
    }
    if(id && manual.some(i=>i.id===id)) { linked.set(id,source); used.add(id); }
    else separate.push(source);
  }
  const pending = categories.filter(c => !confirmed.includes(c.id) &&
    (c.items.some(i => !i.enteredByOwner && !linked.has(i.id)) || (!c.items.length && c.totalRub !== 0)));
  const valued = categories.map(c => {
    const accepted = confirmed.includes(c.id);
    const entries = c.items.filter(i => linked.has(i.id) || accepted || i.enteredByOwner)
      .map(i => linked.has(i.id) ? {...i, valueRub:Number(linked.get(i.id)!.amount)} : i);
    const totalRub = c.items.length ? entries.reduce((sum,i)=>sum+i.valueRub,0) : accepted ? c.totalRub : 0;
    return {...c, items:entries, totalRub};
  });
  const bankTotal = items.filter(s => s.asset_id !== "@skip").reduce((sum,s)=>sum+Number(s.amount),0);
  const independent = valued.reduce((sum,c) => sum + (c.items.length
    ? c.items.reduce((v,i)=>v+(linked.has(i.id) ? 0 : i.valueRub),0) : c.totalRub),0);
  return {pending,linked,separate,valued,bankTotal,total:bankTotal+independent};
}
export function goalPurpose(title:string) {
  return /ипотек/i.test(title)?"mortgage":/машин|автомобил/i.test(title)?"car":null;
}
export function goalSource(title:string, sources:Balance[], purpose=goalPurpose(title)) {
  if(!purpose) return undefined;
  const broker=sources.filter(s=>s.origin==="broker");
  const explicit=broker.find(s=>s.purpose===purpose);
  if(explicit) return explicit;
  const available=broker.filter(s=>!s.purpose);
  const matches=purpose==="mortgage"?available.filter(s=>s.account_type==="ACCOUNT_TYPE_TINKOFF_IIS" || /(?:^|[^а-я])иис(?:$|[^а-я])/i.test(s.name)):
    available.filter(s=>/(?:^|[^а-я])на[\s«"_-]*(?:машину|авто(?:мобиль)?)(?:$|[^а-я])/i.test(s.name));
  return matches.length===1?matches[0]:undefined;
}
export const stamp=(t:string)=>new Date(t).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",dateStyle:"short",timeStyle:"short"});

export function BankAccountSettings() {
  const {money:formatRub}=useValuation();
  const {portfolio:{categories}}=usePortfolio();
  const {items:sources,status,confirmed,refresh}=useBalances();
  const {pending:pendingCategories,linked}=resolveBalances(sources,categories,confirmed);
  const list=useAssetList();
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  async function link(id:string,asset:string) {
    setPending(true);setError("");
    try {
      const res=await fetch(endpoint+"balance-link",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({source_id:id,asset_id:asset})});
      if(!res.ok) throw Error(res.status===409?"Эта позиция уже связана с другим счётом.":"Не удалось сохранить привязку.");
      refresh();
    } catch(e) {setError(e instanceof Error?e.message:"Ошибка связи.");} finally {setPending(false);}
  }
  return <section className="glass-card my-5 space-y-2 p-5" aria-label="Учёт счетов в активах" id="account-mapping">
    <h2 className="text-xl font-semibold">Учёт счетов в активах</h2>
    <p className="text-sm text-slate-400">Здесь можно убрать двойной учёт денег. Если счёт уже есть в твоём портфеле, свяжи его с этой позицией. Если две карты показывают один остаток, учитывай только одну. При отдельных счетах ничего настраивать не нужно.</p>
    {status && <p role="status">{status}</p>}{error && <p role="alert">{error}</p>}
    {!status && <p className="text-xs text-slate-400">{[["vtb","ВТБ"],["tbank","Т-Банк"]].filter(([bank])=>!sources.some(s=>s.origin===bank)).map(([,label])=>label+" · нет остатка в SMS").join(" / ")}</p>}
    {pendingCategories.length>0 && <section className="rounded-lg border border-amber-700/50 p-3">
      <h3 className="font-semibold text-amber-200">Проверить старые оценки</h3>
      <p className="text-sm text-slate-300">Здесь сохранены примеры и прежние копии финансового рынка. Подтверди только самостоятельные активы, которые нужно прибавить к подключённым счетам.</p>
      {pendingCategories.map(c=><details key={c.id} className="my-2"><summary className="cursor-pointer">{c.title} · {formatRub(c.totalRub)}</summary>
        <ul className="py-2 text-sm">{c.items.map(i=><li key={i.id}>{i.name} · {formatRub(i.valueRub)}</li>)}</ul>
        <button type="button" className="rounded-lg border border-slate-600 p-2 text-sm" disabled={pending} onClick={()=>void link("template:"+c.id,"@separate")}>Подтвердить оценку</button>
      </details>)}
    </section>}
    {list.controls}
    {list.rows(sources,s=>s.name,s=>Number(s.amount)).map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 py-3">
      <div><strong>{s.name}</strong><p className="text-xs text-slate-400">{s.origin==="broker"?"Т-Инвестиции":"Остаток из SMS"} · {stamp(s.observed_at)} МСК{Date.now()-Date.parse(s.observed_at)>86400000?" · старше суток":""}</p></div>
      <b className="tabular-nums text-cyan-300">{formatRub(Number(s.amount))}</b>
      <select aria-label={"Учёт "+s.name} value={s.asset_id||""} disabled={pending} onChange={e=>void link(s.id,e.target.value)} className="max-w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm">
        <option value="">{Array.from(linked).find(([,v])=>v.id===s.id)?"Авто · совпало название":"Авто · отдельный счёт"}</option>
        <option value="@separate">Отдельный счёт</option><option value="@skip">Исключить из суммы</option>
        {categories.map(c=><optgroup key={c.id} label={c.title}>{c.items.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>)}
      </select>

      </div>)}
    {!status && !sources.length && <p>Пока нет подтверждённых остатков.</p>}
  </section>;
}
