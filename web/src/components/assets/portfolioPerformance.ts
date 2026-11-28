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

function manualReceipts(id: string, through: string) {
  const receipts: (Payout & {amount: number})[] = [];
  for (const row of loadAssetDetail(id, "fact")?.profitRows ?? []) {
    const [label, year] = row.period.split(" ");
    const index = months.indexOf(label);
    if (index < 0 || !/^\d{4}$/.test(year ?? "") || !Number.isFinite(row.fact)) continue;
    const month = year + "-" + String(index + 1).padStart(2, "0");
    if (month <= through) receipts.push({month, amount:row.fact, currency:"rub", kind:"MANUAL", instrument_key:id, ticker:""});
  }
  return receipts;
}

function manualIncome(id: string, through: string): Amounts | null {
  const receipts = manualReceipts(id, through);
  if (!receipts.length) return null;
  return new Map([["rub", receipts.reduce((sum, row) => sum + row.amount, 0)]]);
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
    const withReceipts = new Set<Position>();
    for (const row of source.payouts??[]) {
      if (row.month>through) continue;
      if (!row.instrument_key && !row.ticker) {unassigned=true;continue;}
      const position = selected.find(p => belongs(row, [p], all));
      if (!position) continue;
      withReceipts.add(position);
      if (row.amount==null || !row.currency || !Number.isFinite(Number(row.amount))) return null;
      addAmount(totals,row.currency,Number(row.amount));
    }
    if (selected.length !== ids.size) return null;
    const covered = source.income_since && source.income_since.slice(0, 7) <= through;
    if (withReceipts.size < selected.length && (!covered || unassigned)) return null;
  } else {
    for (const item of items) {
      const amounts=manualIncome(item.id,through);
      if (!amounts) return null;
      for (const [currency,n] of amounts) addAmount(totals,currency,n);
    }
  }
  return totals;
}

export function holdingReceipts(portfolio:BookPortfolio, items:Holding[], through=observedMonth(new Date())): Payout[] {
  const source=portfolio.source;
  if (source?.origin !== "broker") {
    return items.flatMap(item => manualReceipts(item.id, through)).sort((a,b) => a.month.localeCompare(b.month));
  }
  const all=source.positions??[];
  const ids=new Set(items.map(i=>i.id));
  const selected=all.filter(p=>ids.has(source.id+"/"+key(p)));
  return (source.payouts??[]).filter(row=>row.month<=through && belongs(row,selected,all));
}

function manualForecast(items: Holding[], today: Date): number | null {
  const current=observedMonth(today);
  const [year,month]=current.split("-").map(Number);
  const end=String(year+1)+"-"+String(month).padStart(2,"0");
  let total=0;
  for (const item of items) {
    const plans=(loadAssetDetail(item.id, "plan")?.profitRows??[]).filter(r=>{
      const [label,y]=r.period.split(" ");
      const period=y+"-"+String(months.indexOf(label)+1).padStart(2,"0");
      return period>current && period<=end && Number.isFinite(r.plan);
    });
    if (!plans.length) return null;
    total+=plans.reduce((sum,r)=>sum+r.plan,0);
  }
  return total;
}

type Convert = (value: number, from: string) => number | null;
export type ReturnMetric = { amount: number | null; percent: number | null };
export type HoldingPerformance = {
  basis: number | null;
  price: ReturnMetric;
  actual: ReturnMetric;
  forecast: ReturnMetric;
  total: ReturnMetric;
  asOf?: string;
};
type IncomeForecast = { amount: number | null; yieldOnCost: number | null; asOf?: string };
const moscowDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" });

function projectedPayments(items: Holding[], convert: Convert, today: Date) {
  let amount = 0;
  let oldestDate: string | undefined;
  const valuationDay = Date.parse(moscowDay.format(today));
  for (const item of items) {
    const calendar = item.annualPayouts;
    const units = Number(item.quantity);
    if (!calendar || !Number.isFinite(units) || units <= 0) return null;
    const ageDays = (valuationDay - Date.parse(calendar.asOf)) / 86_400_000;
    if (!Number.isFinite(ageDays) || ageDays < 0 || ageDays > 7) return null;
    if (!oldestDate || calendar.asOf < oldestDate) oldestDate = calendar.asOf;

    for (const [currency, perUnit] of Object.entries(calendar.amounts)) {
      const payment = Number(perUnit);
      if (!currency || !perUnit.trim() || !Number.isFinite(payment) || payment < 0) return null;
      const converted = convert(units * payment, currency);
      if (converted == null || !Number.isFinite(converted)) return null;
      amount += converted;
    }
  }
  return { amount, asOf: oldestDate };
}

function sumKnown(values: (number | null)[]): number | null {
  if (!values.length) return null;
  let total = 0;
  for (const value of values) {
    if (value === null || !Number.isFinite(value)) return null;
    total += value;
  }
  return total;
}

function manualBasis(item: Holding, currentMonth: string): number | null {
  // A first observed market value alone says nothing about what the owner invested.
  // Accept only a ledger starting with an explicit investment and reconciled through
  // the last observed balance. Contributions can be negative for withdrawals.
  const rows = (loadAssetDetail(item.id)?.valueRows ?? []).map(row => {
    const [label, year] = row.period.split(" ");
    const month = months.indexOf(label) + 1;
    return { row, period: month && year ? year + "-" + String(month).padStart(2, "0") : "" };
  });
  if (rows.some(({row, period}) => !period || row.granularity !== "month")) return null;
  const recorded = rows.filter(entry => entry.period <= currentMonth).sort((a,b) => a.period.localeCompare(b.period));
  if (!recorded.length || recorded[0].row.contributionFact <= 0) return null;
  let previousValue = 0;
  let previousPeriod: string | undefined;
  let basis = 0;
  for (const {row, period} of recorded) {
    if (previousPeriod && previousMonth(period) !== previousPeriod) return null;
    if (![row.fact, row.contributionFact, row.growthFact].every(Number.isFinite)) return null;
    const impliedGrowth = row.fact - previousValue - row.contributionFact;
    if (Math.abs(impliedGrowth - row.growthFact) > 0.011) return null;
    basis += row.contributionFact;
    if (basis <= 0) return null;
    previousValue = row.fact;
    previousPeriod = period;
  }
  return !item.unpriced && Math.abs(previousValue - item.valueRub) < 0.011 ? basis : null;
}

function amountAndPercent(amount: number | null, basis: number | null): ReturnMetric {
  return {amount, percent: amount != null && basis != null && basis > 0 ? amount / basis * 100 : null};
}

export function holdingPerformance(
  portfolio: BookPortfolio, items: Holding[], convert: Convert, today = new Date(),
): HoldingPerformance {
  const broker = portfolio.source?.origin === "broker";
  const manual = !portfolio.source;
  const through = observedMonth(today);
  const bases: (number | null)[] = [];
  const gains: (number | null)[] = [];
  for (const item of items) {
    if (manual) {
      const basis = manualBasis(item, through);
      bases.push(basis == null ? null : convert(basis, "rub"));
      gains.push(basis == null ? null : convert(item.valueRub - basis, "rub"));
      continue;
    }
    const units = Number(item.quantity);
    const average = Number(item.averagePrice);
    const pricedUnits = broker && item.currency && Number.isFinite(units) && units > 0;
    const knownBasis = pricedUnits && Number.isFinite(average) && average > 0;
    bases.push(knownBasis ? convert(units * average, item.currency!) : null);
    const price = item.price == null ? null : Number(item.price);
    const gain = knownBasis && price != null && Number.isFinite(price) && price >= 0
      ? units * (price - average) : item.priceGain == null ? null : Number(item.priceGain);
    gains.push(pricedUnits && gain != null && Number.isFinite(gain) ? convert(gain, item.currency!) : null);
  }

  const basis = sumKnown(bases);
  const priceGain = sumKnown(gains);
  const income = holdingIncome(portfolio, items, through);
  const actual = income === null ? null : income.size === 0 ? 0
    : sumKnown([...income].map(([currency, value]) => convert(value, currency)));
  const calendar = broker && items.length ? projectedPayments(items, convert, today) : null;
  const plan = !broker && items.length ? manualForecast(items, today) : null;
  const forecast = calendar?.amount ?? (plan == null ? null : convert(plan, "rub"));
  return {
    basis,
    price: amountAndPercent(priceGain, basis),
    actual: amountAndPercent(actual, basis),
    forecast: amountAndPercent(forecast, basis),
    total: amountAndPercent(sumKnown([priceGain, actual, forecast]), basis),
    asOf: calendar?.asOf,
  };
}

export function aggregateHoldingReturn(portfolios: BookPortfolio[], convert: Convert, today = new Date()) {
  let amount = 0;
  let basis = 0;
  let covered = 0;
  let count = 0;
  for (const portfolio of portfolios) {
    for (const item of portfolio.items) {
      count += 1;
      const result = holdingPerformance(portfolio, [item], convert, today);
      if (result.basis == null || result.basis <= 0 || result.total.amount == null) continue;
      covered += 1;
      amount += result.total.amount;
      basis += result.basis;
    }
  }
  return {...amountAndPercent(covered ? amount : null, basis), covered, count};
}

export function forecastPositionIncome(
  portfolio: BookPortfolio, items: Holding[], convert: Convert, today = new Date(),
): IncomeForecast {
  const { forecast, asOf } = holdingPerformance(portfolio, items, convert, today);
  return { amount: forecast.amount, yieldOnCost: forecast.percent, asOf };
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

export function calendarYearPayoutReturn(portfolios: BookPortfolio[], convert: Convert, today = new Date()) {
  const day = moscowDay.format(today);
  const year = day.slice(0, 4);
  const month = day.slice(0, 7);
  let amount = 0;
  let basis = 0;
  let hasData = false;
  let complete = true;
  function add(value: number | string | null, currency: string | null) {
    const converted = value == null || !currency ? null : convert(Number(value), currency);
    if (converted == null || !Number.isFinite(converted)) {
      complete = false;
      return;
    }
    hasData = true;
    amount += converted;
  }
  for (const portfolio of portfolios) {
    if (!Number.isFinite(portfolio.totalRub)) {
      complete = false;
      continue;
    }
    if (portfolio.totalRub > 0) {
      const converted = convert(portfolio.totalRub, "rub");
      if (converted == null || !Number.isFinite(converted)) complete = false;
      else basis += converted;
    }
    const source = portfolio.source;
    if (source?.origin !== "broker") {
      for (const item of portfolio.items) {
        if (item.assetKind === "Деньги" || item.assetKind === "Задолженность по счёту") continue;
        complete = false;
        for (const receipt of manualReceipts(item.id, month)) {
          if (receipt.month.startsWith(year)) add(receipt.amount, receipt.currency);
        }
        for (const row of loadAssetDetail(item.id, "plan")?.profitRows ?? []) {
          const [label, rowYear] = row.period.split(" ");
          const index = months.indexOf(label);
          if (rowYear === year && index >= Number(month.slice(5))) add(row.plan, "rub");
        }
      }
      continue;
    }

    if (source.income_since && observedMonth(source.observed_at) === month) hasData = true;
    else complete = false;
    for (const receipt of source.payouts ?? []) {
      if (receipt.month.startsWith(year) && receipt.month <= month && (!receipt.day || receipt.day <= day)) {
        add(receipt.amount, receipt.currency);
      }
    }
    for (const position of source.positions ?? []) {
      const units = Number(position.quantity);
      if (!units || ["currency", "available_cash", "metal", "future", "futures", "option"].includes(position.kind)) continue;
      const calendar = position.annualPayouts;
      const age = calendar ? (Date.parse(day) - Date.parse(calendar.asOf)) / 86_400_000 : Infinity;
      if (!calendar?.calendarYear || !(age >= 0 && age <= 7) || calendar.asOf.slice(0, 4) !== year || units < 0) {
        complete = false;
        continue;
      }
      if (!calendar.calendarYear.complete) complete = false;
      for (const payment of calendar.calendarYear.payments) {
        if (!payment.day.startsWith(year) || payment.day <= day) continue;
        for (const [currency, perUnit] of Object.entries(payment.amounts)) add(units * Number(perUnit), currency);
      }
    }
  }
  return { ...amountAndPercent(hasData ? amount : null, basis), year, complete };
}
