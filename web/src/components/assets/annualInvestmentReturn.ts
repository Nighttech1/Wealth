import { loadAssetDetail } from "../../utils/assetDetailStore";
import type { Balance, Position, RoiFlow } from "./BankBalances";
import type { BookPortfolio, Holding } from "./portfolioBook";
import { uniqueAnnualRate as annualMoneyWeightedRate } from "./periodResultRates";
export { annualMoneyWeightedRate };
import { manualBasis } from "./portfolioPerformance";

type CashFlow = { day: string; amount: number; valuation?: boolean };
export type CoverageRow = {id:string; account:string; name:string; rate:number|null; reason:string; value:number|null};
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
  flows.push({day:year+"-12-31",amount:item.valueRub,valuation:true});
  let received = 0, expected = 0;
  let currentPlan = 0, currentFact = 0;
  for (const r of detail.profitRows) {
    const m = period(r.period);
    if (r.granularity !== "month" || m > year+"-12") continue;
    if (m <= month && r.fact) {
      if (m.startsWith(year+"-")) received += r.fact;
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

function brokerFlows(source: Balance, history: DatedFlow[], item: Holding, p: Position, today: string, rates:Record<string,number>): PositionFlows | string {
  if (item.unpriced || item.valueRub<=0) return "Нет положительной оценки. Нужна котировка или подтверждение погашения.";
  const asOf=dayOf(source.observed_at);
  if (!asOf || asOf>today || asOf.slice(0,4)!==today.slice(0,4)) return "Нет актуальной оценки в этом году.";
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
      if (!Number.isFinite(quantity)) return "В журнале пропущено количество валюты.";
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
      if (row.kind==="transfer" && (matches || noKnownInstrument && (!row.ticker || row.ticker===symbol))) return "Перевод бумаг требует подтверждённой исходной стоимости.";
      if (!matches) continue;
      const value=amountRub(row);
      if (row.kind==="buy") { acquired=true; flows.push({day,amount:-Math.abs(value)}); }
      else if (row.kind==="sell") flows.push({day,amount:Math.abs(value)});
      else if (row.kind==="fee" || row.kind==="payout") {
        if (row.kind==="payout" && !/TAX|REPAYMENT|STAMP_DUTY/.test(row.operation_type ?? "") && day.slice(0,4)===today.slice(0,4)) received+=value;
        flows.push({day,amount:value});
      }
    }
  }
  if (!acquired) return currency ? "Нет подтверждённого поступления этой валюты." : "Нет покупки по идентификатору бумаги. Нужна выписка о покупке, переводе или обмене.";
  if (currency && Math.abs(units-Number(p.quantity))>1e-6) return "Количество валюты в журнале расходится с остатком брокера.";
  if (flows.some(f=>!Number.isFinite(f.amount))) return "Для операции отсутствует сумма или исторический курс.";
  const horizon = today.slice(0,4)+"-12-31";
  const terms = p.bondProjection?.terms;
  let incompleteForecast = false;
  const schedule = p.bondProjection?.yearEnd;
  if (p.kind==="bond" && schedule) {
    const meta = p.bondProjection!;
    const face = Number(meta.nominal), units = Number(p.quantity);
    const fx = rates[(meta.currency??"").toUpperCase()];
    if (schedule.through!==horizon || meta.asOf!==asOf || !schedule.principal || !(face>0 && fx>0))
      return "Не подтверждены погашение, амортизация, условия оферты или курс до 31 декабря.";
    if (!schedule.coupons) return "До 31 декабря не подтверждён купонный график, сумма или право на купон.";
    let returned = 0;
    for (const pay of schedule.principal) {
      if (pay.day<=today || pay.day>horizon) return "Требуется свежая оценка после возврата номинала.";
      const n=Number(pay.amount);
      if (!(n>0)) return "Неизвестна сумма возврата номинала.";
      returned += n;
      flows.push({day:pay.day, amount:n*units*fx});
    }
    if (returned>face+1e-7) return "Сумма погашений превышает остаток номинала.";
    const remaining = Math.max(0,1-returned/face);
    let terminal = item.valueRub*remaining;
    if (schedule.coupons.accruedAtEnd!=null && remaining>0) {
      const clean = Number(p.price);
      if (!p.price || !(clean>0) || !p.currency || p.currency.toUpperCase()!==meta.currency?.toUpperCase())
        return "Не подтверждена чистая цена облигации в валюте номинала.";
      terminal=(clean*remaining+Number(schedule.coupons.accruedAtEnd))*units*fx;
    }
    flows.push({day:horizon,amount:terminal,valuation:true});
  } else if (p.kind==="bond" && (!terms || (terms.horizon==="offer" && terms.maturity<=horizon))) {
    return "Нужен подтверждённый график до 31 декабря.";
  } else if (terms && terms.maturity<=horizon) {
    const redemption = terms.payments.at(-1);
    const fx = rates[terms.currency.toUpperCase()];
    if (!redemption || redemption.day!==terms.maturity || !(fx>0) || Number(redemption.amount)<=0)
      return "Нет подтверждённой суммы погашения или курса.";
    const principal=terms.payments.filter(p=>p.kind==="principal");
    for (const pay of principal.length ? principal : [redemption]) {
      if(pay.day<=today) return "Нужен обновлённый график погашений.";
      flows.push({day:pay.day, amount:Number(pay.amount)*Number(p.quantity)*fx});
    }
    flows.push({day:horizon, amount:0, valuation:true});
  } else {
    if (terms?.payments.some(p=>p.kind==="principal" && p.day<=horizon))
      return "Нужна оценка остатка после частичной амортизации.";
    flows.push({day:horizon, amount:item.valueRub, valuation:true});
  }
  if (["share","bond","etf"].includes(p.kind)) {
    const calendar=p.annualPayouts;
    const age=calendar ? (Date.parse(today)-Date.parse(calendar.asOf))/dayMs : Infinity;
    if (!calendar?.calendarYear || !(age>=0 && age<=7) || calendar.asOf.slice(0,4)!==today.slice(0,4)) {
      incompleteForecast=true;
    } else {
      incompleteForecast ||= !calendar.calendarYear.complete;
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
  let coveredValue=0, totalValue=0, allPriced=true;
  const valuationDays: string[]=[];
  const rows:CoverageRow[]=[];
  for (const portfolio of portfolios) {
    const source=portfolio.source;
    const history = source && observedFlows(source);
    for (const item of portfolio.items) {
      if (item.cashUnit==="RUB" || item.assetKind==="Задолженность по счёту") continue;
      eligible++;
      const priced=!item.unpriced && Number.isFinite(item.valueRub) && !(source?.origin==="broker" && item.valueRub<=0);
      if (!priced) allPriced=false;
      else totalValue+=item.valueRub;
      const p=source?.positions?.find(q=>source.id+"/"+(q.uid||q.figi||q.instrument)===item.id);
      const result=source ? p && history && brokerFlows(source,history,item,p,today,rates) : manualFlows(item,today);
      const row:CoverageRow={id:item.id,account:portfolio.title,name:item.name,rate:null,reason:"",value:priced?item.valueRub:null};
      rows.push(row);
      if (!result || typeof result==="string") {
        row.reason=typeof result==="string"?result:source?"Нет полного журнала операций или связанной позиции.":"Нет датированных вложений или текущей оценки.";
        continue;
      }
      if (result.incompleteForecast) {
        incomplete++;
        row.reason=p?.kind==="etf"?"Не подтверждены порядок и календарь выплат фонда.":"Неполный календарь выплат или нет курса ожидаемой выплаты.";
        continue;
      }
      const rate=annualMoneyWeightedRate(result.flows);
      if (rate==null) {
        const firstBuy=result.flows.filter(f=>f.amount<0).map(f=>f.day).sort()[0];
        row.reason=result.flows.some(f=>f.amount>0 && firstBuy && f.day<firstBuy)
          ?"Поступление предшествует первой известной покупке. Нужна история приобретения или обмена."
          :"Датированные потоки не дают однозначной годовой ставки.";
        continue;
      }
      row.rate=rate;
      percentages.push(rate);
      valuationDays.push(result.asOf);
      received+=result.received;
      expected+=result.expected;
      for (const flow of result.flows) combined.push(flow);
      coveredValue += item.valueRub;
    }
  }
  percentages.sort((a,b)=>a-b);
  const covered=percentages.length;
  const median=covered ? (percentages[Math.floor((covered-1)/2)]+percentages[Math.floor(covered/2)])/2 : null;
  valuationDays.sort();
  const valueCoverage = allPriced && totalValue>0 ? 100*coveredValue/totalValue : null;
  return {median, rows, pricedCount:rows.filter(r=>r.value!=null).length, pricedCoverage:totalValue>0?100*coveredValue/totalValue:null, valueCoverage, weighted:annualMoneyWeightedRate(combined), covered, eligible, incomplete, received, expected,
    firstValuation:valuationDays[0], lastValuation:valuationDays.at(-1)};
}
