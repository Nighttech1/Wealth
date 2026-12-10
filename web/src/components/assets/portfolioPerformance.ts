import { loadAssetDetail } from "../../utils/assetDetailStore";
import { loadSnapshots } from "../../utils/assetDynamicsSnapshots";
import { brokerDynamicsReturn, observedPositionValue, positionInSnapshot } from "./brokerDynamicsReturn";
import type { DynamicsColumn, DynamicsExtras } from "../../utils/assetDynamics";
import type { Balance, Payout, Position } from "./BankBalances";
import type { BookPortfolio, Holding } from "./portfolioBook";

const months = ["Янв","Фев","Мар","Апр","Май","Июн","Июл","Авг","Сен","Окт","Ноя","Дек"];
const monthFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone:"Europe/Moscow", year:"numeric", month:"2-digit",
});
export const observedMonth = (date: string | Date) => monthFormat.format(new Date(date));
function previousMonth(month:string) {
  const [y,m]=month.split("-").map(Number);
  return m === 1 ? (y-1)+"-12" : y+"-"+String(m-1).padStart(2,"0");
}
const key = (p:Position) => p.uid || p.figi || p.instrument;
const value = observedPositionValue;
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
      const current = source.positions ?? [];
      const holding = current.find(p => source.id+"/"+key(p)===item.id);
      const position = holding && positionInSnapshot(holding,positionMonth(source,id) ?? [],current);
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
    if (!calendar || calendar.trailingComplete===false || !calendar.amounts || !Number.isFinite(units) || units <= 0) return null;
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

export function manualBasis(item: Holding, currentMonth: string): number | null {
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
    const pricedUnits = (broker || item.cashUnit) && item.currency && Number.isFinite(units) && units > 0;
    const knownBasis = pricedUnits && Number.isFinite(average) && average > 0;
    bases.push(knownBasis ? convert(units * average, item.currency!) : null);
    const price = item.price == null ? null : Number(item.price);
    const gain = knownBasis && price != null && Number.isFinite(price) && price >= 0
      ? units * (price - average) : item.priceGain == null ? null : Number(item.priceGain);
    gains.push(pricedUnits && gain != null && Number.isFinite(gain) ? convert(gain, item.currency!) : null);
  }

  const basis = sumKnown(bases);
  const priceGain = sumKnown(gains);
  // Uninvested cash has no security distributions. Its return is its exchange-rate change.
  const distributing = items.filter(item => !item.cashUnit);
  const onlyCash = items.length > 0 && distributing.length === 0;
  const income = onlyCash ? new Map<string, number>() : holdingIncome(portfolio, distributing, through);
  const actual = income === null ? null : income.size === 0 ? 0
    : sumKnown([...income].map(([currency, value]) => convert(value, currency)));
  const calendar = broker && distributing.length ? projectedPayments(distributing, convert, today) : null;
  const plan = !broker && items.length ? manualForecast(items, today) : null;
  const forecast = onlyCash ? 0 : calendar?.amount ?? (plan == null ? null : convert(plan, "rub"));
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
  if (!periods.length) return {profit:null,profitability:null};
  if (source.origin !== "broker") return brokerDynamicsReturn(source,items,col,entire);
  const end=periods[periods.length-1]!;
  const latest=positionMonth(source,end);
  const all=latest??source.positions??[];
  const current=source.positions ?? [];
  const selected=select(current).map(p=>positionInSnapshot(p,all,current) ?? p);
  const relevant=(r:Pick<Payout,"instrument_key"|"ticker">)=>entire || belongs(r,selected,all);
  const periodPayouts=(source.payouts??[]).filter(r=>periods.includes(r.month));
  const payouts=periodPayouts.filter(relevant);
  const currencies=new Map<string,number>();
  for (const r of payouts) if (r.amount!=null && r.currency) currencies.set(r.currency,(currencies.get(r.currency)??0)+Number(r.amount));
  const payoutText=[...currencies.keys()].some(c=>c!=="rub")
    ? [...currencies].map(([c,v])=>v.toLocaleString("ru-RU",{maximumFractionDigits:2})+" "+c.toUpperCase()).join(" + ") : undefined;
  const covered=since!=null && end>=since && (entire || selected.length>0 && latest!=null);
  const profit = (covered || payouts.length) && payouts.every(r=>r.currency==="rub" && r.amount!=null)
    ? payouts.reduce((n,r)=>n+Number(r.amount),0) : null;
  const measured = brokerDynamicsReturn(source,items,col,entire);
  const hasUnassignedPayout = !entire && periodPayouts.some(r=>!r.instrument_key && !r.ticker);
  const roiBasis = hasUnassignedPayout && !measured.roiBasis?.includes("нераспределённых")
    ? [measured.roiBasis,"без нераспределённых выплат"].filter(Boolean).join(" · ") : measured.roiBasis;
  return {...measured, roiBasis, profit, payoutText,
    payoutAmounts: payoutText && payouts.every(r=>r.currency && r.amount!=null) ? currencies : undefined};

}

export function calendarYearPayoutReturn(portfolios: BookPortfolio[], convert: Convert, today = new Date(), reportingCurrency="RUB") {
  const day = moscowDay.format(today);
  const year = day.slice(0, 4);
  const month = day.slice(0, 7);
  let received = 0, expected = 0;
  let hasForecast = false, hasReceipts = false;
  let basis = 0;
  let basisComplete = true;
  let hasData = false;
  let complete = true;
  const gaps:{name:string;reason:string}[]=[];
  let subject="";
  function missing(reason:string) {
    complete=false;
    gaps.push({name:subject,reason});
  }
  function add(side: "received"|"expected", value: number | string | null, currency: string | null,
    source?: Balance, paymentDay?: string) {
    const unit = currency?.toUpperCase();
    let converted = value == null || !unit ? null : convert(Number(value), unit);
    if (side==="received" && unit && unit!==reportingCurrency && value!=null) {
      const rates = paymentDay && source?.fx_by_day?.[paymentDay];
      const from = unit==="RUB" ? 1 : rates && Number(rates[unit]);
      const to = reportingCurrency==="RUB" ? 1 : rates && Number(rates[reportingCurrency]);
      converted = from && to && from>0 && to>0 ? Number(value)*from/to : null;
    }
    if (converted == null || !Number.isFinite(converted)) {
      missing("Нет суммы выплаты или курса её валюты.");
      return;
    }
    hasData = true;
    if (side==="received") {received+=converted; hasReceipts=true;}
    else {expected+=converted; hasForecast=true;}
  }
  for (const portfolio of portfolios) {
    subject=portfolio.title;
    if (!Number.isFinite(portfolio.totalRub)) {
      basisComplete=false; missing("Нет оценки стоимости счёта.");
      continue;
    }
    if (portfolio.totalRub > 0) {
      const converted = convert(portfolio.totalRub, "rub");
      if (converted == null || !Number.isFinite(converted)) {basisComplete=false; missing("Нет курса для оценки счёта.");}
      else basis += converted;
    }
    const source = portfolio.source;
    if (source?.origin !== "broker") {
      for (const item of portfolio.items) {
        if (item.assetKind === "Деньги" || item.assetKind === "Задолженность по счёту") continue;
        subject=portfolio.title+" · "+item.name;
        missing("Для ручной позиции полнота выплат не подтверждена.");
        for (const receipt of manualReceipts(item.id, month)) {
          if (receipt.month.startsWith(year)) add("received",receipt.amount,receipt.currency);
        }
        const paidThisMonth = manualReceipts(item.id,month).filter(r=>r.month===month).reduce((sum,r)=>sum+r.amount,0);
        for (const row of loadAssetDetail(item.id, "plan")?.profitRows ?? []) {
          const [label, rowYear] = row.period.split(" ");
          const index = months.indexOf(label);
          if (rowYear !== year || row.granularity!=="month" || index < Number(month.slice(5))-1) continue;
          const sign = Math.sign(row.plan);
          const remaining = index === Number(month.slice(5))-1
            ? sign*Math.max(0,Math.abs(row.plan)-Math.max(0,sign*paidThisMonth)) : row.plan;
          add("expected",remaining,"rub");
        }
      }
      continue;
    }

    if (source.income_since && observedMonth(source.observed_at) === month) {
      hasData = hasReceipts = true;
      if (source.income_since.slice(0,10)>year+"-01-01" && !source.roi_complete) missing("Журнал выплат не покрывает начало года.");
    }
    else missing("Нет актуального журнала выплат счёта.");
    for (const receipt of source.payouts ?? []) {
      if (/TAX|REPAYMENT|STAMP_DUTY/.test(receipt.kind ?? "")) continue;
      if (receipt.month.startsWith(year) && receipt.month <= month && (!receipt.day || receipt.day <= day)) {
        add("received",receipt.amount,receipt.currency,source,receipt.day);
      }
    }
    for (const position of source.positions ?? []) {
      const units = Number(position.quantity);
      if (!units || ["currency", "available_cash", "metal", "future", "futures", "option"].includes(position.kind)) continue;
      subject=portfolio.title+" · "+(position.name || position.instrument || "Позиция");
      const calendar = position.annualPayouts;
      const age = calendar ? (Date.parse(day) - Date.parse(calendar.asOf)) / 86_400_000 : Infinity;
      if (!calendar?.calendarYear || !(age >= 0 && age <= 7) || calendar.asOf.slice(0, 4) !== year || units < 0) {
        missing(units<0?"Календарь выплат для короткой позиции не рассчитывается.":"Нет актуального календаря выплат на этот год.");
        continue;
      }
      if (!calendar.calendarYear.complete) missing("Календарь будущих выплат неполный.");
      else hasForecast=true;
      for (const payment of calendar.calendarYear.payments) {
        if (!payment.day.startsWith(year) || payment.day <= day) continue;
        for (const [currency, perUnit] of Object.entries(payment.amounts)) add("expected",units * Number(perUnit), currency);
      }
    }
  }
  return { ...amountAndPercent(hasData ? received+expected : null, basis), year, complete, basis, basisComplete, gaps,
    received: hasReceipts ? received : null, expected: hasForecast || complete ? expected : null };
}
