import { loadAssetDetail } from "../../utils/assetDetailStore";
import { loadSnapshots } from "../../utils/assetDynamicsSnapshots";
import type { DynamicsColumn, DynamicsExtras } from "../../utils/assetDynamics";
import type { Balance, Payout, Position } from "./BankBalances";
import type { BookPortfolio, Holding } from "./portfolioBook";

const months = ["Янв","Фев","Мар","Апр","Май","Июн","Июл","Авг","Сен","Окт","Ноя","Дек"];
export const observedMonth = (date:string | Date) => new Intl.DateTimeFormat("sv-SE", {
  timeZone:"Europe/Moscow", year:"numeric", month:"2-digit",
}).format(new Date(date));
function previousMonth(month:string) {
  const [y,m]=month.split("-").map(Number);
  return m === 1 ? (y-1)+"-12" : y+"-"+String(m-1).padStart(2,"0");
}
const key = (p:Position) => p.uid || p.figi || p.instrument;
function value(p:Position) {
  if (p.valueRub != null) return Number(p.valueRub);
  return p.currency?.toLowerCase()==="rub" && p.price != null
    ? Number(p.quantity)*(Number(p.price)+Number(p.accrued ?? 0)) : null;
}
function positionMonth(source:Balance, month:string) {
  return month===observedMonth(source.observed_at) ? source.positions : source.month_ends?.[month]?.positions;
}
export function brokerPeriodValue(source:Balance, period:DynamicsColumn, item?:Holding) {
  const last=observedMonth(source.observed_at);
  for (const {id} of [...period.calendarMonths].reverse()) {
    if (id>last) continue;
    if (!item || source.origin!=="broker") {
      const n=id===last ? source.amount : source.month_ends?.[id]?.amount;
      if(n!=null) return Number(n);
    } else {
      const position=positionMonth(source,id)?.find(p=>source.id+"/"+key(p)===item.id);
      if(position) return value(position);
    }
  }
  return null;
}
function belongs(row:Pick<Payout,"instrument_key"|"ticker">, positions:Position[], all:Position[]) {
  if (row.instrument_key) return positions.some(p=>p.uid===row.instrument_key || p.figi===row.instrument_key);
  return !!row.ticker && all.filter(p=>p.ticker===row.ticker).length===1 && positions.some(p=>p.ticker===row.ticker);
}

type Amounts = Map<string,number>;
function addAmount(totals:Amounts, currency:string, amount:number) {
  const key=currency.toLowerCase();
  totals.set(key,(totals.get(key)??0)+amount);
}

function manualIncome(id:string, through:string): Amounts | null {
  const totals:Amounts=new Map();
  for (const row of loadAssetDetail(id)?.profitRows??[]) {
    const [label,year]=row.period.split(" ");
    const index=months.indexOf(label);
    if (index>=0 && year && year+"-"+String(index+1).padStart(2,"0")<=through)
      addAmount(totals,"rub",row.fact);
  }
  return totals.size ? totals : null;
}

export function holdingIncome(portfolio:BookPortfolio, items:Holding[], through=observedMonth(new Date())): Amounts | null {
  if (!items.length) return null;
  const source=portfolio.source;
  const totals:Amounts=new Map();
  if (source?.origin==="broker") {
    const all=source.positions??[];
    const ids=new Set(items.map(i=>i.id));
    const selected=all.filter(p=>ids.has(source.id+"/"+key(p)));
    let unassigned=false;
    for (const row of source.payouts??[]) {
      if (row.month>through) continue;
      if (!row.instrument_key && !row.ticker) {unassigned=true;continue;}
      if (!belongs(row,selected,all)) continue;
      if (row.amount==null || !row.currency) return null;
      addAmount(totals,row.currency,Number(row.amount));
    }
    if (!totals.size && (!source.income_since || !selected.length || unassigned)) return null;
  } else {
    for (const item of items) {
      const amounts=manualIncome(item.id,through);
      if (!amounts) return null;
      for (const [currency,n] of amounts) addAmount(totals,currency,n);
    }
  }
  return totals;
}

export function holdingReceipts(portfolio:BookPortfolio, items:Holding[]) {
  const source=portfolio.source;
  const all=source?.positions??[];
  const ids=new Set(items.map(i=>i.id));
  const selected=all.filter(p=>ids.has(source?.id+"/"+key(p)));
  const month=observedMonth(new Date());
  return (source?.payouts??[]).filter(row=>row.month<=month && belongs(row,selected,all));
}

// An annual cash-flow estimate uses twelve complete months, excluding the current partial month.
export function forecastIncome(portfolio:BookPortfolio,items:Holding[],today=new Date()): Amounts|null {
  const current=observedMonth(today);
  const [year,month]=current.split("-").map(Number);
  const start=String(year-1)+current.slice(4);
  const source=portfolio.source;
  if (!items.length) return null;
  if (source?.origin==="broker") {
    if (!source.income_since || source.income_since>start+"-01" || observedMonth(source.observed_at)<current) return null;
    const payouts=(source.payouts??[]).filter(p=>p.month>=start && p.month<current);
    return holdingIncome({...portfolio,source:{...source,payouts}},items,current);
  }
  const end=String(year+1)+"-"+String(month).padStart(2,"0");
  let total=0;
  for (const item of items) {
    const plans=(loadAssetDetail(item.id)?.profitRows??[]).filter(r=>{
      const [label,y]=r.period.split(" ");
      const period=y+"-"+String(months.indexOf(label)+1).padStart(2,"0");
      return period>current && period<=end && Number.isFinite(r.plan) && r.plan!==0;
    });
    if (!plans.length) return null;
    total+=plans.reduce((sum,r)=>sum+r.plan,0);
  }
  return new Map([["rub",total]]);
}

export function portfolioSummary(book:BookPortfolio[], now=new Date()) {
  const month=observedMonth(now), prev=previousMonth(month);
  const income=new Map<string,number>();
  let complete=true, delta=0, hasIncome=false;
  const add=(currency:string,n:number)=>income.set(currency,(income.get(currency)??0)+n);
  const snapshots=loadSnapshots();
  for (const p of book) {
    const source=p.source;
    if (source) {
      const close=source.month_ends?.[prev];
      if (close && observedMonth(source.observed_at)===month) delta+=p.totalRub-Number(close.amount);
      else complete=false;
      if(source.origin!=="broker") {
        for (const [c,n] of holdingIncome(p,p.items,month)??[]) {add(c,n);hasIncome=true;}
      }
      if (source.income_since || source.payouts?.length) hasIncome=true;
      for (const pay of source.payouts??[]) if (pay.month<=month && pay.amount!=null && pay.currency) add(pay.currency,Number(pay.amount));
    } else {
      for (const i of p.items) {
        const detail=loadAssetDetail(i.id);
        const [y,m]=prev.split("-");
        const before=snapshots[prev]?.[i.id] ?? detail?.valueRows.find(r=>r.period===months[Number(m)-1]+" "+y)?.fact;
        if (before==null) complete=false; else delta+=i.valueRub-before;
        for (const [c,n] of manualIncome(i.id,month)??[]) {add(c,n);hasIncome=true;}
      }
    }
  }
  return {income,hasIncome,change:complete && book.length ? delta : null};
}

export type BrokerMetrics = DynamicsExtras & { roiBasis?:string; payoutAmounts?: Map<string,number>; payoutText?:string };
export function brokerMetrics(source:Balance, items:Holding[], col:DynamicsColumn, entire=false): BrokerMetrics {
  const ids=new Set(items.map(i=>i.id));
  const select=(all:Position[])=>all.filter(p=>ids.has(source.id+"/"+key(p)));
  const since=source.income_since?.slice(0,7);
  const asOf=observedMonth(source.observed_at);
  const periods=col.calendarMonths.map(m=>m.id).filter(m=>m<=asOf);
  if (!periods.length || source.origin!=="broker") return {profit:null,profitability:null};
  const end=periods[periods.length-1]!;
  const start=periods[0]!;
  const latest=positionMonth(source,end);
  const all=latest??source.positions??[];
  const selected=select(all);
  const relevant=(r:Pick<Payout,"instrument_key"|"ticker">)=>entire || belongs(r,selected,all);
  const periodPayouts=(source.payouts??[]).filter(r=>periods.includes(r.month));
  const payouts=periodPayouts.filter(relevant);
  const unattributed=!entire && periodPayouts.some(r=>!r.instrument_key && !r.ticker);
  const currencies=new Map<string,number>();
  for (const r of payouts) if (r.amount!=null && r.currency) currencies.set(r.currency,(currencies.get(r.currency)??0)+Number(r.amount));
  const payoutText=[...currencies.keys()].some(c=>c!=="rub")
    ? [...currencies].map(([c,v])=>v.toLocaleString("ru-RU",{maximumFractionDigits:2})+" "+c.toUpperCase()).join(" + ") : undefined;
  const covered=since!=null && end>=since && (entire || selected.length>0 && latest!=null);
  const profit = (covered || payouts.length) && !unattributed && payouts.every(r=>r.currency==="rub" && r.amount!=null)
    ? payouts.reduce((n,r)=>n+Number(r.amount),0) : null;
  const opening=positionMonth(source,previousMonth(start));
  // Use cash actually committed during the period as the denominator. Account-level
  // trades are internal reallocations, so this calculation is only for securities.
  if (!entire && selected.length && selected.every(p=>["share","bond","etf"].includes(p.kind)) && opening && latest && profit!=null) {
    const before = select(opening).map(value), after=selected.map(value);
    const trades=(source.trades??[]).filter(r=>periods.includes(r.month) && relevant(r));
    if (before.every((v):v is number=>v!=null) && after.every((v):v is number=>v!=null) && trades.every(t=>t.currency==="rub")) {
      const invested=before.reduce((a,b)=>a+b,0)+trades.reduce((n,t)=>n+Number(t.purchases),0);
      if (invested>0) return {profit,profitability:100*(after.reduce((a,b)=>a+b,0)+profit+trades.reduce((n,t)=>n+Number(t.proceeds),0)-invested)/invested,roiBasis:"за период"};
    }
  }
  // The first observation has no opening valuation. Show the broker's price
  // return for open securities, explicitly labelled with its different horizon.
  const priced=latest ? selected.filter(p=>p.gainPercent!=null) : [];
  let cost=0,gain=0;
  for (const p of priced) {
    const v=value(p), change=Number(p.gainPercent)/100;
    if (v==null || change<=-1 || !Number(p.price)) continue;
    const clean=v*Number(p.price)/(Number(p.price)+Number(p.accrued??0));
    cost+=clean/(1+change);
    gain+=clean-clean/(1+change);
  }
  const roi=priced.length===1 ? Number(priced[0].gainPercent) : cost>0 ? 100*gain/cost : null;
  if (roi==null && profit===0 && selected.length>0 && latest && selected.every(p=>p.kind==="available_cash" && p.instrument==="RUB")) {
    return {profit,profitability:0,roiBasis:"рублёвый остаток"};
  }
  return {profit,payoutText,payoutAmounts:payoutText && !unattributed && payouts.every(r=>r.currency && r.amount!=null)?currencies:undefined,profitability:roi,roiBasis:roi==null?undefined:"цена с покупки"};
}
