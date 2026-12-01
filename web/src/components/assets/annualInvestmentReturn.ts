import { loadAssetDetail } from "../../utils/assetDetailStore";
import type { Balance, Position, RoiFlow } from "./BankBalances";
import type { BookPortfolio, Holding } from "./portfolioBook";
import { manualBasis } from "./portfolioPerformance";

type CashFlow = { day: string; amount: number; valuation?: boolean };
type PositionFlows = { flows: CashFlow[]; incompleteForecast: boolean; received: number; expected: number; asOf: string };
const dayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" });
const dayMs = 86400000;
const months = ["Янв","Фев","Мар","Апр","Май","Июн","Июл","Авг","Сен","Окт","Ноя","Дек"];
const percent = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2});
export const annualPercent = (n: number | null) => n == null ? "—" : percent.format(n) + " %";

function dayOf(t: string) {
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? dayFormat.format(ms) : "";
}

// ACT/365. Reject roots which require the investor to borrow from the asset:
// capital outstanding must stay nonnegative after each intermediate cash flow.
export function annualMoneyWeightedRate(flows: CashFlow[]): number | null {
  const grouped = new Map<number,number>();
  for (const {day,amount} of flows) {
    const date = Date.parse(day);
    if (!Number.isFinite(date) || !Number.isFinite(amount)) return null;
    grouped.set(date,(grouped.get(date) ?? 0)+amount);
  }
  // A confirmed write-off with no proceeds is the -100% boundary. A missing quote
  // or an unvalued list of purchases has no terminal observation and stays unknown.
  const terminal = flows.filter(f=>f.valuation && f.amount===0).map(f=>f.day).sort().at(-1);
  if (terminal && flows.every(f=>f.amount<=0 && f.day<=terminal)
      && flows.some(f=>f.amount<0 && f.day<terminal)) return -100;
  const days = [...grouped].filter(([,v])=>v!==0).sort(([a],[b])=>a-b);
  if (days.length < 2 || days[0][1] >= 0 || days.at(-1)![1] <= 0) return null;
  const scale = days.reduce((largest,[,v])=>Math.max(largest,Math.abs(v)),0);
  const steps = days.slice(1).map(([date,cash],i)=>({ years:(date-days[i][0])/(365*dayMs), cash:cash/scale }));
  function remaining(logRate: number) {
    let balance = -days[0][1]/scale;
    for (const step of steps) {
      balance = balance*Math.exp(logRate*step.years)-step.cash;
      if (balance < -1e-12) return balance;
    }
    return balance;
  }
  let lo = -32, hi = 32;
  if (remaining(lo) >= 0 || remaining(hi) <= 0) return null;
  for (let i=0; i<85; i++) {
    const mid=(lo+hi)/2;
    if (remaining(mid)<0) lo=mid; else hi=mid;
  }
  // An intermediate withdrawal can bound admissible rates without a final root.
  let balance = -days[0][1]/scale;
  for (const step of steps) balance=balance*Math.exp(hi*step.years)-step.cash;
  return Math.abs(balance) < 1e-7 ? Math.expm1(hi)*100 : null;
}

function manualFlows(item: Holding, today: string): PositionFlows | null {
  const detail = loadAssetDetail(item.id);
  if (!detail || manualBasis(item,today.slice(0,7)) == null) return null;
  const flows: CashFlow[] = [];
  function period(period: string) {
    const [month,year] = period.split(" ");
    return year+"-"+String(months.indexOf(month)+1).padStart(2,"0");
  }
  function lastDay(month: string) {
    const [year,m]=month.split("-").map(Number);
    return new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);
  }
  let asOf = "";
  const month=today.slice(0,7), year=today.slice(0,4);
  for (const r of detail.valueRows) {
    const m=period(r.period);
    if (m>month) continue;
    const day = m===month ? today : lastDay(m);
    if (day>asOf) asOf=day;
    if (r.contributionFact) flows.push({day,amount:-r.contributionFact});
  }
  if (!asOf || asOf.slice(0,4)!==year) return null;
  flows.push({day:asOf,amount:item.valueRub,valuation:true});
  let received = 0, expected = 0;
  let currentPlan = 0, currentFact = 0;
  for (const r of detail.profitRows) {
    const m = period(r.period);
    if (r.granularity !== "month" || !m.startsWith(year+"-")) continue;
    if (m <= month && r.fact) {
      received += r.fact;
      flows.push({day:m===month ? today : lastDay(m), amount:r.fact});
    }
    if (m === month) {
      currentPlan += r.plan;
      currentFact += r.fact;
    } else if (m > month && r.plan) {
      expected += r.plan;
      flows.push({day:lastDay(m), amount:r.plan});
    }
  }
  // A monthly plan is the full month's target. Only same-direction receipts
  // fulfil it, and exceeding the target never creates an offsetting forecast.
  const sign = Math.sign(currentPlan);
  const remaining = sign * Math.max(0, Math.abs(currentPlan) - Math.max(0, sign * currentFact));
  if (remaining) {
    expected += remaining;
    flows.push({day:lastDay(month), amount:remaining});
  }
  return {flows,incompleteForecast:false,received,expected,asOf};
}

function amountRub(row: RoiFlow) {
  const raw=row.amount_rub ?? (row.currency?.toLowerCase()==="rub" ? row.amount : null);
  return raw==null || String(raw).trim()==="" ? NaN : Number(raw);
}

type DatedFlow = { row: RoiFlow; day: string };

function observedFlows(source: Balance): DatedFlow[] | null {
  if (!source.roi_complete || !source.roi_flows) return null;
  const cutoff = Date.parse(source.observed_at);
  if (!Number.isFinite(cutoff)) return null;
  const result: DatedFlow[] = [];
  for (const row of source.roi_flows) {
    const time = Date.parse(row.at);
    if (!Number.isFinite(time)) return null;
    if (time <= cutoff) result.push({ row, day: dayFormat.format(time) });
  }
  return result;
}

function brokerFlows(source: Balance, history: DatedFlow[], item: Holding, p: Position, today: string, rates:Record<string,number>): PositionFlows | null {
  if (item.unpriced || item.valueRub<=0) return null;
  const asOf=dayOf(source.observed_at);
  if (!asOf || asOf>today || asOf.slice(0,4)!==today.slice(0,4)) return null;
  const flows: CashFlow[]=[];
  const currency=p.kind==="available_cash" ? p.instrument?.toLowerCase() : undefined;
  const universe=source.positions ?? [];
  const symbol=p.ticker || p.instrument;
  const uniqueSymbol=symbol && universe.filter(q=>(q.ticker || q.instrument)===symbol).length===1;
  const uniqueInstrument = p.instrument && universe.filter(q=>q.instrument===p.instrument).length===1;
  const positionKeys=[p.uid,p.figi,uniqueInstrument ? p.instrument : undefined].filter(Boolean);
  const accountKeys=new Set(universe.flatMap(q=>[q.uid,q.figi,q.instrument]).filter(Boolean));
  let acquired=false, units=0, received=0, expected=0;
  for (const {row, day} of history) {
    if (currency) {
      const quantity=(row.currency?.toLowerCase()===currency ? Number(row.amount) : 0)
        +(row.fx_unit?.toLowerCase()===currency ? Number(row.fx_quantity) : 0);
      if (!Number.isFinite(quantity)) return null;
      if (!quantity) continue;
      units+=quantity;
      acquired ||= quantity>0;
      flows.push({day,amount:-Math.sign(quantity)*Math.abs(amountRub(row))});
    } else {
      // Earlier payloads stored UID/FIGI or ticker in instrument. Prefer explicit
      // keys; only use a ticker fallback when it identifies one position.
      const exact=Boolean(row.instrument_key && positionKeys.includes(row.instrument_key));
      const sameSymbol=Boolean(uniqueSymbol && symbol===row.ticker);
      const conflictingKey=row.instrument_key && accountKeys.has(row.instrument_key) && !exact;
      const matches=exact || !conflictingKey && sameSymbol;
      const noKnownInstrument=!row.instrument_key || !accountKeys.has(row.instrument_key);
      if (row.kind==="transfer" && (matches || noKnownInstrument && (!row.ticker || row.ticker===symbol))) return null;
      if (!matches) continue;
      const value=amountRub(row);
      if (row.kind==="buy") { acquired=true; flows.push({day,amount:-Math.abs(value)}); }
      else if (row.kind==="sell") flows.push({day,amount:Math.abs(value)});
      else if (row.kind==="fee" || row.kind==="payout" && day.slice(0,4)===today.slice(0,4)) {
        if (row.kind==="payout") received+=value;
        flows.push({day,amount:value});
      }
    }
  }
  if (!acquired || currency && Math.abs(units-Number(p.quantity))>1e-6) return null;
  flows.push({day:asOf,amount:item.valueRub,valuation:true});
  let incompleteForecast=false;
  if (["share","bond","etf"].includes(p.kind)) {
    const calendar=p.annualPayouts;
    const age=calendar ? (Date.parse(today)-Date.parse(calendar.asOf))/dayMs : Infinity;
    if (!calendar?.calendarYear || !(age>=0 && age<=7) || calendar.asOf.slice(0,4)!==today.slice(0,4)) {
      incompleteForecast=true;
    } else {
      incompleteForecast=!calendar.calendarYear.complete;
      for (const payment of calendar.calendarYear.payments) {
        if (payment.day<=today || payment.day.slice(0,4)!==today.slice(0,4)) continue;
        for (const [ccy,price] of Object.entries(payment.amounts)) {
          const rate=rates[ccy.toUpperCase()];
          if (!(rate>0) || !price.trim()) {incompleteForecast=true;continue;}
          const amount = Number(p.quantity)*Number(price)*rate;
          expected+=amount;
          flows.push({day:payment.day,amount});
        }
      }
    }
  }
  return {flows,incompleteForecast,received,expected,asOf};
}

export function annualInvestmentReturn(portfolios: BookPortfolio[], rates:Record<string,number>, date=new Date()) {
  const today=dayFormat.format(date);
  const percentages: number[]=[];
  const combined: CashFlow[]=[];
  let eligible=0, incomplete=0, received=0, expected=0;
  const valuationDays: string[]=[];
  for (const portfolio of portfolios) {
    const source=portfolio.source;
    const history = source && observedFlows(source);
    for (const item of portfolio.items) {
      if (item.cashUnit==="RUB" || item.assetKind==="Задолженность по счёту") continue;
      eligible++;
      const p=source?.positions?.find(q=>source.id+"/"+(q.uid||q.figi||q.instrument)===item.id);
      const result=source ? p && history && brokerFlows(source,history,item,p,today,rates) : manualFlows(item,today);
      if (!result) continue;
      const rate=annualMoneyWeightedRate(result.flows);
      if (rate==null) continue;
      percentages.push(rate);
      valuationDays.push(result.asOf);
      received+=result.received;
      expected+=result.expected;
      for (const flow of result.flows) combined.push(flow);
      if (result.incompleteForecast) incomplete++;
    }
  }
  percentages.sort((a,b)=>a-b);
  const covered=percentages.length;
  const median=covered ? (percentages[Math.floor((covered-1)/2)]+percentages[Math.floor(covered/2)])/2 : null;
  valuationDays.sort();
  return {median, weighted:annualMoneyWeightedRate(combined), covered, eligible, incomplete, received, expected,
    firstValuation:valuationDays[0], lastValuation:valuationDays.at(-1)};
}
