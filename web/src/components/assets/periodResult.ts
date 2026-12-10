import { Wallet } from "lucide-react";
import { loadAssetDetail } from "../../utils/assetDetailStore";
import { parseMonthPeriod } from "../../utils/planFactAutomation";
import type { Balance, Position, RoiFlow } from "./BankBalances";
import type { BookPortfolio, Holding } from "./portfolioBook";
import { positionInSnapshot } from "./brokerDynamicsReturn";
import { uniqueAnnualRate, type DatedCash } from "./periodResultRates";

export type ResultPeriod = "ytd" | "month" | "all";
type N = number | null;
type Money = number | string | null;
type Flow = RoiFlow & {operation_type?:string; quantity?:Money; transfer_value?:Money; transfer_currency?:string|null;
  instrument_name?:string; instrument_kind?:string|null; value_before_rub?:Money; account_before_rub?:Money};
type Source = Balance & {fx_by_day?:Record<string,Record<string,number>>};
type Snapshot = {at:string; amount:Money; positions?:Position[]|null};
type PositionFact = PeriodFact & { item:Holding; closed:boolean };
export type PortfolioPeriodResult = {start:string; end:string; currency:string; positions:PositionFact[]; account:PeriodFact};
export type PeriodFact = {
  amount:N; percent:N; annualRate:N; method:string; reason:string; percentReason:string; days:number;
  currency:string; periodStart:string; asOf:string; origin:string; status:"positive"|"negative"|"zero"|"unknown";
  received:N; priceChange:N; fees:N; taxes:N; purchases:N; sales:N; redemptions:N; accruedChange:N; coupons:N;
  opening:N; closing:N; deposits:N; withdrawals:N; localAmount:N; localCurrency:string|null; rubAmount:N; fxEffect:N;
  internalTransfers:{day:string;original:string;value:number}[];
  fifoRealized:N; fifoCostRemaining:N; taxNote:string; investorFlows:DatedCash[];
  exactFlowDates:boolean;
};
const msDay=86400000;
const dateFormat=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Moscow"});
function day(at:string|Date) {
  if(typeof at==="string" && /^\d{4}-\d{2}-\d{2}$/.test(at)) return at;
  const t=typeof at==="string"?Date.parse(at):at.getTime();
  return Number.isFinite(t)?dateFormat.format(t):"";
}
const num=(v:Money|undefined):N=>v==null || String(v).trim()==="" || !Number.isFinite(Number(v)) ? null : Number(v);
const add=(a:N,b:N):N=>a==null || b==null ? null : a+b;
const sub=(a:N,b:N):N=>a==null || b==null ? null : a-b;
const minus=(v:N):N=>v==null?null:-v;
const round=(n:number)=>Math.sign(n)*Math.round((Math.abs(n)+Number.EPSILON)*100)/100;
const prevDay=(d:string)=>new Date(Date.parse(d)-msDay).toISOString().slice(0,10);
const daysBetween=(a:string,b:string)=>Math.max(0, Math.round((Date.parse(b)-Date.parse(a))/msDay)||0);
const localCode=(p:Position)=>(p.kind==="available_cash" ? p.instrument : p.currency)?.toUpperCase() ?? null;
function empty(start:string,end:string,currency:string,origin:string):PeriodFact {
  return {amount:null,percent:null,annualRate:null,method:"",reason:"Нет оценки или полной истории операций за период.",
    percentReason:"Нет данных для расчёта процента.",days:daysBetween(start,end),currency,periodStart:start,asOf:end,origin,status:"unknown",
    received:null,priceChange:null,fees:null,taxes:null,purchases:null,sales:null,redemptions:null,accruedChange:null,coupons:null,
    opening:null,closing:null,deposits:null,withdrawals:null,localAmount:null,localCurrency:null,rubAmount:null,fxEffect:null,internalTransfers:[],fifoRealized:null,fifoCostRemaining:null,taxNote:"Учтены проведённые удержания. Окончательный налог за период не подтверждён.",investorFlows:[],exactFlowDates:true};
}
function mark(f:PeriodFact,amount:N) {
  f.amount=amount==null?null:round(amount);
  f.status=f.amount==null?"unknown":f.amount===0?"zero":f.amount>0?"positive":"negative";
  if (f.amount!=null) f.reason="";
}
function fx(s:Source|null, date:string, amount:N, from:string|null|undefined, to:string):N {
  if (amount==null) return null;
  if (amount===0) return 0;
  from=from?.toUpperCase();
  if (!from) return null;
  if (from===to) return amount;
  const rates=s?.fx_by_day?.[date];
  const a=from==="RUB"?1:num(rates?.[from]), b=to==="RUB"?1:num(rates?.[to]);
  return a!=null && b!=null && a>0 && b>0?amount*a/b:null;
}
function marketValue(s:Source,p:Position|undefined,at:string,ccy:string):N {
  if (!p) return null;
  const units=num(p.quantity), code=localCode(p);
  if (units===0) return 0;
  if (units===null) return null;
  if (p.kind==="available_cash") return fx(s,at,units,code,ccy);
  const price=num(p.price), accrued=num(p.accrued);
  if (price===0 || (p.kind==="bond" && accrued===null)) return null;
  // valueRub for some legacy bonds excludes accrued interest; always use the dirty price.
  const local=price==null?null:units*(price+(accrued??0));
  if (ccy===code && local!=null) return local;
  if (p.kind!=="bond" && num(p.valueRub)!=null && num(p.valueRub)!==0) return fx(s,at,num(p.valueRub),"RUB",ccy);
  return fx(s,at,local,code,ccy);
}

type Kind="purchases"|"sales"|"redemptions"|"received"|"fees"|"taxes"|"deposits"|"withdrawals"|"unknown"|"other";
function classify(row:Flow):Kind {
  const op=row.operation_type?.replace(/^OPERATION_TYPE_/,"")??"";
  if (op.startsWith("BOND_REPAYMENT")) return "redemptions";
  if (/TAX|STAMP_DUTY/.test(op)) return "taxes";
  if (/FEE|PENALTY|OVER_COM/.test(op) || row.kind==="fee") return "fees";
  if (row.kind==="buy") return "purchases";
  if (row.kind==="sell") return "sales";
  if (row.kind==="deposit") return "deposits";
  if (row.kind==="withdrawal") return "withdrawals";
  if (row.kind==="transfer") return op==="INPUT_SECURITIES"?"deposits":op==="OUTPUT_SECURITIES"?"withdrawals":"unknown";
  if (row.kind==="payout" || /DIVIDEND_TRANSFER|VARMARGIN/.test(op)) return "received";
  return "other";
}
function movement(s:Source,r:Flow,date:string,ccy:string):N {
  if (r.kind==="transfer") return fx(s,date,num(r.transfer_value),r.transfer_currency,ccy);
  if (ccy==="RUB" && num(r.amount_rub)!==null) return num(r.amount_rub);
  return fx(s,date,num(r.amount),r.currency,ccy) ?? fx(s,date,num(r.amount_rub),"RUB",ccy);
}
type Principal = {at:string; value:N; before:N};
function finishReturn(f:PeriodFact, principal:Principal[], cash:DatedCash[], openingDay=f.periodStart) {
  if (f.amount===null || f.opening===null || f.closing===null) return;
  f.investorFlows=[{day:openingDay,amount:-f.opening,label:"Начальная оценка"},...cash,
    {day:f.asOf,amount:f.closing,valuation:true,label:"Конечная оценка"}];
  f.annualRate=uniqueAnnualRate(f.investorFlows);
  let base=f.opening;
  if (base===0 && principal[0]?.value!=null && principal[0].value>0) {
    const first=principal[0];
    base=first.value!;
    f.days=daysBetween(day(first.at),f.asOf);
    principal=principal.slice(1);
  }
  // A final complete sale is the terminal proceeds, not a second investment.
  if(f.closing===0 && principal.length===1 && (principal[0].value??0)<0) principal=[];
  if (base<=0) {f.percentReason="Нет положительной исходной инвестиции.";return;}
  if (!principal.length) {
    f.percent=100*f.amount/base; f.method="Простая"; f.percentReason="";return;
  }
  // Chain values directly before each capital flow. Payouts are distributions,
  // hence part of the numerator once, in their own subperiod.
  let product=1, at=f.periodStart, denominator=base;
  const distributions=cash.filter(c=>!(c as DatedCash & {capital?:boolean}).capital);
  let pos=0;
  for (const flow of principal) {
    const until=day(flow.at);
    if(flow.before===null || flow.value===null || denominator<=0 ||
       distributions.some(v=>v.day===until)) {
      f.percentReason="Для TWR нужны оценки и порядок выплат на границах денежных потоков.";return;
    }
    let extras=0;
    while(pos<distributions.length && distributions[pos].day<until) extras+=distributions[pos++].amount;
    product*=(flow.before+extras)/denominator;
    denominator=flow.before+flow.value;at=until;
  }
  const remaining=distributions.slice(pos).reduce((sum,r)=>sum+r.amount,0);
  if(Math.abs(denominator)<1e-8 && f.closing===0 && !remaining) {
    f.percent=100*(product-1);f.method="TWR";f.percentReason="";return;
  }
  if(denominator<=0 || at>f.asOf) {f.percentReason="Нет положительной базы последнего подпериода.";return;}
  f.percent=100*(product*(f.closing+remaining)/denominator-1); f.method="TWR";f.percentReason="";
}

function snapshots(s:Source):Snapshot[] {
  const result:Snapshot[]=[];
  for(const row of [...Object.values(s.month_starts??{}),...Object.values(s.month_ends??{})]) {
    if(row.observed_at) result.push({at:row.observed_at,amount:row.amount,positions:row.positions});
  }
  result.push({at:s.observed_at,amount:s.amount,positions:s.positions});
  return result.filter(s=>!!day(s.at)).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}
function ids(p:Position) {return [p.uid,p.figi,p.instrument].filter((x):x is string=>!!x);}
function identityKeys(p:Position) {
  // The broker also places a human ticker in "instrument". A ticker shared by
  // two listings must never merge distinct UIDs or FIGIs.
  if(p.uid || p.figi) return [p.uid,p.figi,p.instrument===p.ticker?null:p.instrument].filter((x):x is string=>!!x);
  return ids(p);
}
type Window={start:string;end:string;open?:Snapshot;close?:Snapshot; fromZero:boolean;complete:boolean; flows:Flow[]; unassignedTransfer:boolean};
function boundary(s:Source, period:ResultPeriod, requested:string):Window {
  const history=snapshots(s);
  const close=history.filter(p=>day(p.at)<=requested).at(-1);
  const end=close?day(close.at):requested;
  const since=day(s.roi_since??s.income_since??"");
  let start=period==="month"?requested.slice(0,7)+"-01":period==="ytd"?requested.slice(0,4)+"-01-01":since||day(history[0]?.at??"")||requested;
  const prior=history.filter(p=>day(p.at)<start).at(-1);
  // The previous calendar close must be observed: an older, unrelated monthly
  // snapshot is not a January 1 valuation. Use an explicit midnight mark as well.
  const open=prior && day(prior.at)===prevDay(start)?prior:
    history.find(p=>Date.parse(p.at)===Date.parse(start+"T00:00:00+03:00"));
  const fromZero=!!s.roi_complete && !!since && since>=start && since<=end;
  if(period==="all" && since) start=since;
  const lower=open?Date.parse(open.at):Date.parse(start+"T00:00:00+03:00")-1;
  const stop=close?Date.parse(close.at):0;
  const flows=(s.roi_flows as Flow[]|undefined??[]).filter(r=>Date.parse(r.at)>lower && Date.parse(r.at)<=stop && day(r.at)>=start)
    .sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  const complete=!!s.roi_flows && (s.roi_complete===true || !!since && since<=start);
  return {start,end,open,close,fromZero,complete,flows,
    unassignedTransfer:flows.some(r=>r.kind==="transfer" && !r.instrument_key && !r.ticker)};
}
function tally(s:Source,w:Window,ccy:string,rows:Flow[],startValue:N,endValue:N,account:boolean,position?:Position,openingUnits:N=null) {
  const f=empty(w.start,w.end,ccy,"Оценки и исполненные операции брокера");
  f.opening=startValue;f.closing=endValue;
  const totals:Record<Exclude<Kind,"unknown"|"other">,N>={purchases:0,sales:0,redemptions:0,received:0,fees:0,taxes:0,deposits:0,withdrawals:0};
  let coupons:N=0, unsupported=false, units=openingUnits;
  const principal:Principal[]=[], cash:(DatedCash & {capital?:boolean})[]=[];
  for(const r of rows) {
    const k=classify(r);
    if(k==="unknown" || k==="other") {
      // Ignore account-level internal trades/settlements for total account performance.
      // An unidentified security transfer can change its external capital.
      if(k==="unknown" || !account && k==="other") unsupported=true;
      continue;
    }
    const d=day(r.at), v=movement(s,r,d,ccy);
    const abs=v==null?null:Math.abs(v);
    const cost=k==="taxes" || k==="fees";
    const amount=cost?minus(v):k==="received"?v:abs;
    totals[k]=add(totals[k],amount);
    if(r.operation_type==="OPERATION_TYPE_COUPON") coupons=add(coupons,v);
    const external=k==="deposits" || k==="withdrawals";
    if(account && external && abs!=null && /TRANS_IIS_BS|TRANS_BS_BS/.test(r.operation_type??"")) {
      f.internalTransfers.push({day:d,original:(r.currency??"").toUpperCase()+"/"+Math.abs(Number(r.amount)),value:k==="deposits"?abs:-abs});
    }
    if(account && !external) continue;
    const capital=external || k==="purchases" || k==="sales" || k==="redemptions";
    const invested=k==="purchases" || k==="deposits";
    const cashAmount=capital ? (invested?minus(abs):abs) : v;
    if(cashAmount!=null && cashAmount!==0) {
      cash.push({day:d,amount:cashAmount,capital,label:external ? (invested?"Пополнение":"Вывод") : undefined});
      if(capital) {
        // If a synchronized portfolio mark is timestamped exactly at execution,
        // use only a mark explicitly described as before the flow.
        let before=fx(s,d,num(account?r.account_before_rub:r.value_before_rub),"RUB",ccy);
        const price=num(r.execution_price);
        if(before==null && units!=null && position && ["share","etf"].includes(position.kind)
           && (k==="purchases" || k==="sales") && price!=null && price>0) {
          before=fx(s,d,units*price,r.execution_currency,ccy);
        }
        principal.push({at:r.at,value:-cashAmount,before});
      }
    } else if(capital && cashAmount===null) principal.push({at:r.at,value:null,before:null});
    if(!account && capital) {
      const quantity=num(r.quantity);
      if(k!=="redemptions" || r.operation_type==="OPERATION_TYPE_BOND_REPAYMENT_FULL") {
        units=quantity==null?null:add(units,invested?quantity:-quantity);
      }
    }
  }
  if (!w.complete || w.end<w.start) {
    f.reason=w.end<w.start?"Нет оценки в выбранном периоде.":"Журнал операций не покрывает начало периода.";return f;
  }
  Object.assign(f,totals); f.coupons=coupons;
  const delta=sub(endValue,startValue);
  const marked=add(sub(delta,totals.deposits),totals.withdrawals);
  if(account) mark(f,unsupported?null:marked);
  else {
    f.priceChange=add(add(sub(marked,totals.purchases),totals.sales),totals.redemptions);
    mark(f,unsupported?null:sub(sub(add(f.priceChange,f.received),f.fees),f.taxes));
  }
  if(f.amount===null) f.reason=unsupported?"Неизвестен тип или стоимость движения инструмента.":
    startValue==null?"Нет стоимости на начало периода или курса на эту дату.":
    endValue==null?"Нет подтверждённой конечной цены, НКД или курса.":
    "Отсутствует сумма операции, стоимость переноса или исторический курс.";
  finishReturn(f,principal,cash,w.open ? day(w.open.at) : w.start);
  return f;
}
function cashResult(s:Source,w:Window,p:Position,startQty:N,endQty:N,ccy:string) {
  const f=empty(w.start,w.end,ccy,"Остаток валюты и движения брокерского счёта");
  const code=p.instrument?.toUpperCase();
  f.opening=fx(s,w.open?day(w.open.at):w.start,startQty,code,ccy);
  f.closing=fx(s,w.end,endQty,code,ccy);
  if(!w.complete || w.end<w.start || startQty==null || endQty==null || !code) {
    f.reason=!w.complete?"Журнал операций не покрывает начало периода.":w.end<w.start?"Нет оценки в выбранном периоде.":
      startQty==null?"Нет начального остатка в валюте.":endQty==null?"Нет конечного остатка в валюте.":"Не указана валюта остатка.";
    return f;
  }
  let inUnits=0,change:N=0,credit:N=0, paid=0,received=0;
  const cash:(DatedCash & {capital?:boolean})[]=[], principal:Principal[]=[];
  for(const r of w.flows) {
    const units=add(r.currency?.toUpperCase()===code?num(r.amount):0,r.fx_unit?.toUpperCase()===code?num(r.fx_quantity):0);
    if(units===null) {f.reason="Неизвестна сумма движения валюты.";return f;}
    if(!units) continue;
    const date=day(r.at),value=fx(s,date,units,code,ccy);
    inUnits+=units; change=add(change,value);
    // Cash interest is earned by the cash holding; ordinary security payouts
    // enter cash as transfers from the originating investment.
    if(["OPERATION_TYPE_OVERNIGHT","OPERATION_TYPE_OVER_INCOME"].includes(r.operation_type??"") && !r.instrument_key) {
      credit=add(credit,value);continue;
    }
    if(value!=null) {
      cash.push({day:date,amount:-value,capital:true});
      principal.push({at:r.at,value,before:null});
      if(value>0) received+=value; else paid-=value;
    }
  }
  if(Math.abs(startQty+inUnits-endQty)>1e-6*Math.max(1,Math.abs(endQty))) {f.reason="Остаток валюты не сходится с движениями.";return f;}
  f.priceChange=sub(sub(f.closing,f.opening),change); f.fxEffect=f.priceChange;
  f.received=credit;f.deposits=received;f.withdrawals=paid; f.fees=f.taxes=f.purchases=f.sales=f.redemptions=f.coupons=0;
  mark(f,add(f.priceChange,credit)); finishReturn(f,principal,cash,w.open ? day(w.open.at) : w.start);
  return f;
}
function snapshotPosition(snapshot:Snapshot|undefined,p:Position,universe:Position[]) {
  return snapshot?.positions ? positionInSnapshot(p,snapshot.positions,universe) : undefined;
}
function nameOf(p:Position) {return [p.name || p.instrument,p.ticker?.slice(-4)].filter(Boolean).join(" · ") || "Закрытая позиция";}
const kinds:Record<string,string>={share:"Акции",bond:"Облигации",etf:"Фонды",futures:"Фьючерсы",available_cash:"Деньги"};
function brokerResult(portfolio:BookPortfolio,period:ResultPeriod,ccy:string,requested:string):PortfolioPeriodResult {
  const s:Source=portfolio.source!;
  const w=boundary(s,period,requested), universe:Position[]=[];
  const aliases=new Map<string,Position>(), tickerIds=new Map<string,Set<Position>>();
  function register(p:Position) {
    if(p.kind==="currency") return;
    const keys=identityKeys(p);
    let owner=keys.map(k=>aliases.get(k)).find(Boolean);
    if(!owner && !p.uid && !p.figi && (p.ticker||p.instrument)) {
      const matching=tickerIds.get(p.ticker||p.instrument!);
      if(matching?.size===1) owner=[...matching][0];
    }
    if(!owner) {owner=p;universe.push(p);}
    for (const id of keys) aliases.set(id,owner);
    if(p.ticker){const set=tickerIds.get(p.ticker)??new Set();set.add(owner);tickerIds.set(p.ticker,set);}
  }
  for(const p of w.close?.positions??[]) register(p);
  for(const p of w.open?.positions??[]) register(p);
  // Restore identity and name from earlier observations for securities sold in this period.
  const historyById=new Map<string,Position>();
  for(const point of snapshots(s)) if(day(point.at)<=w.end) {
    for(const position of point.positions??[]) for(const id of ids(position)) historyById.set(id,position);
  }
  for(const r of w.flows) {
    if(!r.instrument_key || aliases.has(r.instrument_key) || r.fx_unit) continue;
    if(!["purchases","sales","redemptions"].includes(classify(r)) && r.kind!=="transfer") continue;
    const previous=historyById.get(r.instrument_key);
    register(previous??{instrument:r.instrument_key,ticker:r.ticker,kind:r.instrument_kind??"other",
      name:r.instrument_name??r.ticker,quantity:"0",currency:r.currency,price:null});
  }
  const byPosition=new Map<Position,Flow[]>(), boughtBefore=new Set<Position>(), firstBuy=new Set<Position>();
  const match=(r:Flow)=> (r.instrument_key?aliases.get(r.instrument_key):undefined) ??
    (!r.instrument_key && tickerIds.get(r.ticker)?.size===1 ? [...tickerIds.get(r.ticker)!][0]:undefined);
  for(const r of s.roi_flows??[]) {
    const p=match(r);
    if(p && day(r.at)<w.start) boughtBefore.add(p);
  }
  for(const r of w.flows){
    const p=match(r);if(!p)continue;
    const list=byPosition.get(p)??[];
    if(!list.length && (r.kind==="buy" || r.operation_type==="OPERATION_TYPE_INPUT_SECURITIES")) firstBuy.add(p);
    list.push(r);byPosition.set(p,list);
  }
  const current=new Map(portfolio.items.map(item=>[item.id,item]));
  const positions:PositionFact[]=[];
  for(const p of universe){
    const opening=snapshotPosition(w.open,p,universe), closing=snapshotPosition(w.close,p,universe);
    const trades=byPosition.get(p)??[];
    // A journal covering this window can prove a zero opening even if earlier
    // account history is unavailable. Reconcile executed units to the closing mark.
    const stockTrades=trades.filter(r=>r.kind==="buy" || r.kind==="sell");
    const netUnits=stockTrades.reduce((sum,r)=>sum+(r.kind==="buy"?1:-1)*Number(r.quantity),0);
    const reconciledEntry=["share","etf","bond"].includes(p.kind) && w.complete && !w.unassignedTransfer &&
      !opening && firstBuy.has(p) && closing && netUnits>0 && num(closing.quantity)===netUnits &&
      stockTrades.every(r=>num(r.quantity)!=null && Number(r.quantity)>0) &&
      trades.every(r=>["purchases","sales","fees","taxes","received"].includes(classify(r))) &&
      !w.flows.some(r=>["buy","sell","transfer"].includes(r.kind) && !r.fx_unit && !match(r));
    const newPosition=reconciledEntry || w.fromZero || (s.roi_complete && !boughtBefore.has(p) && firstBuy.has(p) && !w.unassignedTransfer);
    const openQty=opening?num(opening.quantity):w.open?.positions || newPosition ? 0:null;
    const exit=trades.some(r=>r.kind==="sell" || /REPAYMENT_FULL|OUTPUT_SECURITIES|WRITEOFF/.test(r.operation_type??""));
    const closed=Array.isArray(w.close?.positions) && (!closing || num(closing.quantity)===0) && exit;
    if(!closing && !trades.length && !opening) continue;
    const code=localCode(p);
    const atOpen=w.open?day(w.open.at):w.start;
    function compute(report:string) {
      if(p.kind==="available_cash") return cashResult(s,w,p,openQty,closing?num(closing.quantity):null,report);
      const a=opening?marketValue(s,opening,atOpen,report):openQty===0?0:null;
      const b=closing?marketValue(s,closing,w.end,report):closed?0:null;
      const f=tally(s,w,report,trades,a,b,false,p,openQty);
      if(w.unassignedTransfer){mark(f,null);f.annualRate=null;f.investorFlows=[];f.reason="Перенос бумаг не сопоставлен с инструментом.";}
      if(p.kind==="bond") {
        const accrued=(q:Position|undefined,date:string,noUnits:boolean)=>!q && noUnits?0:
          q && num(q.quantity)!==null && num(q.accrued)!==null?fx(s,date,Number(q.quantity)*Number(q.accrued),q.currency,report):null;
        f.accruedChange=sub(accrued(closing,w.end,closed),accrued(opening,atOpen,openQty===0));
      }
      return f;
    }
    const f=compute(ccy);
    if(period==="all" && f.amount!=null && p.kind!=="available_cash" && w.fromZero) {
      const fifo=fifoResult(s,trades,ccy,closed?0:num(closing?.quantity));
      if(fifo) {f.fifoRealized=fifo.realized;f.fifoCostRemaining=fifo.remaining;}
    }
    const local=code===ccy?f:code?compute(code):null;
    const rub=ccy==="RUB"?f:code==="RUB"?local:compute("RUB");
    f.localAmount=local?.amount??null;f.localCurrency=code;f.rubAmount=rub?.amount??null;
    f.fxEffect=sub(f.amount,fx(s,w.end,f.localAmount,code,ccy));
    const itemId=s.id+"/"+ids(p)[0];
    const item=current.get(itemId)??{id:itemId,name:nameOf(p),assetKind:kinds[p.kind]??"Прочие инструменты",
      valueRub:closing?marketValue(s,closing,w.end,"RUB")??0:0,metric:"",icon:Wallet,quantity:closing?.quantity??"0",currency:p.currency};
    positions.push({...f,item,closed});
  }
  const accountValue=(ccy:string)=>tally(s,w,ccy,w.flows,
    w.open?fx(s,day(w.open.at),num(w.open.amount),"RUB",ccy):w.fromZero?0:null,
    w.close?fx(s,w.end,num(w.close.amount),"RUB",ccy):null,true);
  const account=accountValue(ccy);
  account.localCurrency="RUB";account.localAmount=account.rubAmount=(ccy==="RUB"?account:accountValue("RUB")).amount;
  account.fxEffect=sub(account.amount,fx(s,w.end,account.rubAmount,"RUB",ccy));
  return {positions,account,start:w.start,end:w.end,currency:ccy};
}

// FIFO breakdown is available only with reconciled executed quantities from inception.
// The main period P&L always uses opening/closing marks and never depends on lot choice.
function fifoResult(s:Source,movements:Flow[],ccy:string,endUnits:N) {
  let realized=0, totalUnits=0, first=0;
  const lots:{units:number;cost:number}[]=[];
  for(const r of movements) {
    const k=classify(r);
    if(!["purchases","sales","redemptions","deposits","withdrawals"].includes(k)) continue;
    const value=movement(s,r,day(r.at),ccy);
    const amount=value==null?null:Math.abs(value), qty=num(r.quantity);
    if(amount==null) return null;
    if(k==="redemptions" && r.operation_type!=="OPERATION_TYPE_BOND_REPAYMENT_FULL") {
      // An amortization pays back capital pro rata across the remaining lots.
      if(totalUnits<=0)return null;
      for(let i=first;i<lots.length;i++) lots[i].cost-=amount*lots[i].units/totalUnits;
      continue;
    }
    if(qty==null || qty<=0)return null;
    if(k==="purchases" || k==="deposits") {lots.push({units:qty,cost:amount});totalUnits+=qty;continue;}
    let left=qty, basis=0;
    while(left>1e-9 && first<lots.length) {
      const lot=lots[first], used=Math.min(left,lot.units), cost=lot.cost*used/lot.units;
      left-=used;lot.units-=used;lot.cost-=cost;basis+=cost;
      if(lot.units<1e-9)first++;
    }
    if(left>1e-9)return null;
    totalUnits-=qty;realized+=amount-basis;
  }
  if(endUnits==null || Math.abs(totalUnits-endUnits)>1e-7)return null;
  return {realized:round(realized),remaining:round(lots.slice(first).reduce((n,v)=>n+v.cost,0))};
}

function monthlyKey(period:string) {
  const parsed=parseMonthPeriod(period);
  return parsed?parsed.year+"-"+String(parsed.month+1).padStart(2,"0"):"";
}
function monthEnd(key:string) {const [year,month]=key.split("-").map(Number);return new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);}
function manualResult(portfolio:BookPortfolio,period:ResultPeriod,ccy:string,requested:string):PortfolioPeriodResult {
  const start=period==="month"?requested.slice(0,7)+"-01":period==="ytd"?requested.slice(0,4)+"-01-01":"";
  const items=portfolio.items.map(item=>{
    const detail=loadAssetDetail(item.id,"fact");
    const ledger=(detail?.valueRows??[]).filter(r=>r.granularity==="month").map(r=>({key:monthlyKey(r.period),r}))
      .filter(e=>e.key && e.key<=requested.slice(0,7)).sort((a,b)=>a.key.localeCompare(b.key));
    const first=start || (ledger[0]?.key?ledger[0].key+"-01":requested);
    const before=ledger.find(e=>e.key===prevDay(first).slice(0,7));
    const active=ledger.filter(e=>e.key>=first.slice(0,7));
    const last=active.at(-1), end=last? (monthEnd(last.key)>requested?requested:monthEnd(last.key)):requested;
    const f=empty(first,end,ccy,"Месячные факты владельца");
    const knownStart=!!before || !!active[0] && active[0]===ledger[0] && active[0].r.contributionFact>0;
    const payouts=(detail?.profitRows??[]).filter(r=>r.granularity==="month" && monthlyKey(r.period)>=first.slice(0,7)
      && monthlyKey(r.period)<=end.slice(0,7));
    if(ccy==="RUB") f.received=payouts.length && payouts.every(r=>Number.isFinite(r.fact))?payouts.reduce((a,r)=>a+r.fact,0):null;
    if (ccy!=="RUB") f.reason="Нет исторических курсов для ручной оценки.";
    else if (knownStart && last) {
      f.opening=before?num(before.r.fact):0;f.closing=num(last.r.fact);
      const deposit=/вклад|депозит/i.test(item.assetKind??item.name);
      const invested=active.reduce((a,e)=>a+e.r.contributionFact,0);
      const capital=active.map(e=>({at:monthEnd(e.key)>end?end:monthEnd(e.key),value:e.r.contributionFact,before:null})).filter(e=>e.value);
      const contiguous=(!before || active[0]?.key===first.slice(0,7)) &&
        active.every((e,i)=>i===0 || prevDay(e.key+"-01").slice(0,7)===active[i-1].key);
      const flowsKnown=active.every(e=>Number.isFinite(e.r.contributionFact));
      f.deposits=capital.reduce((a,e)=>a+Math.max(0,e.value),0);
      f.withdrawals=capital.reduce((a,e)=>a+Math.max(0,-e.value),0);
      if(contiguous && flowsKnown && f.opening!=null && f.closing!=null) {
        const growth=f.closing-f.opening-invested;
        // Monthly deposit values already contain capitalized interest.
        // Rent and other externally paid income are added separately.
        if(deposit || f.received!=null) {
          f.priceChange=deposit?sub(growth,f.received):growth;
          mark(f,growth+(deposit?0:f.received??0));
          const payments=deposit?[]:payouts.map(r=>({day:monthEnd(monthlyKey(r.period))>end?end:monthEnd(monthlyKey(r.period)),amount:r.fact}));
          finishReturn(f,capital,[...capital.map(e=>({day:e.at,amount:-e.value,capital:true})),...payments].sort((a,b)=>a.day.localeCompare(b.day)));
          // Owner inputs are monthly; annualizing fabricated intra-month dates would be misleading.
          if(capital.length || payments.some(e=>e.amount)) {f.exactFlowDates=false;f.annualRate=null;}
          f.rubAmount=f.localAmount=f.amount;f.localCurrency="RUB";f.fxEffect=0;
        }
      }
    }
    if(f.amount==null && portfolio.source && portfolio.source.origin!=="broker") f.reason="Из SMS подтверждён остаток счёта. Нет полного журнала внешних потоков и начислений.";
    return {...f,item,closed:false};
  });
  const actualStart=start||items.map(f=>f.periodStart).sort()[0]||requested;
  const end=items.length && items.every(p=>p.asOf===items[0].asOf)?items[0].asOf:requested;
  const account=combineFacts(items,actualStart,end,ccy);
  return {positions:items,account,start:actualStart,end,currency:ccy};
}

function combineFacts(rows:PeriodFact[],start:string,end:string,currency:string) {
  const f=empty(start,end,currency,"Сумма согласованных оценок и потоков");
  if(rows.length===1) return {...rows[0]};
  if(!rows.length || rows.some(p=>p.periodStart!==start || p.asOf!==end || p.currency!==currency)) {
    f.reason="Границы оценок или валюта портфелей не совпадают.";return f;
  }
  for(const key of ["opening","closing","received","fees","taxes","purchases","sales","redemptions","deposits","withdrawals","coupons","rubAmount","fxEffect"] as const) {
    f[key]=rows.reduce<N>((v,row)=>add(v,row[key]),0);
  }
  const sum=rows.reduce<N>((v,row)=>add(v,row.amount),0);mark(f,sum);
  if(rows.some(p=>p.amount==null)){f.reason="Неполный охват позиций или счетов.";return f;}
  if(rows.every(p=>p.investorFlows.length>0)) {
    const byDay=new Map<string,number>();
    for(const row of rows) for(const r of row.investorFlows) byDay.set(r.day,(byDay.get(r.day)??0)+r.amount);
    f.investorFlows=rows.flatMap(row=>row.investorFlows);
    f.exactFlowDates=rows.every(row=>row.exactFlowDates);
    if (f.exactFlowDates) f.annualRate=uniqueAnnualRate(f.investorFlows);
    if (f.opening!=null && f.opening>0 && f.amount!=null && !Array.from(byDay).some(([date,v])=>date>=start && date<end && Math.abs(v)>1e-6)){
      f.percent=100*f.amount/f.opening;f.method="Простая";f.percentReason="";
    }
  }
  return f;
}
export function consolidateAccounts(reports:PortfolioPeriodResult[]):PeriodFact {
  const first=reports[0], accounts=reports.map(p=>p.account);
  const combined=combineFacts(accounts,first?.start??"",first?.end??"",first?.currency??"RUB");
  if(accounts.length<2 || combined.deposits==null || combined.withdrawals==null) return combined;
  // Pair the broker's explicit own-account transfers across different included accounts.
  // A unilateral or undocumented transfer stays external to this reporting perimeter.
  const transfers=accounts.flatMap((r,index)=>r.internalTransfers.map(t=>({...t,index})));
  const used=new Set<number>();
  for (const t of transfers) {
    if(t.value<=0) continue;
    const matching=transfers.findIndex((other,i)=>!used.has(i) && other.index!==t.index && other.day===t.day &&
      other.original===t.original && Math.abs(other.value+t.value)<1e-7);
    if(matching<0) continue;
    used.add(matching);
    combined.deposits-=t.value;combined.withdrawals-=t.value;
  }
  return combined;
}
// Before an account opened it contributed zero to the investor's combined portfolio.
// Only extend that boundary when the broker confirms an inception-complete journal.
export function brokerLifetimeResult(portfolios:BookPortfolio[], currency:string, date=new Date()):PeriodFact|null {
  const sources=portfolios.flatMap(p=>p.source?.origin==="broker"?[p.source]:[]);
  if(!sources.length || sources.some(s=>!s.roi_complete || !s.roi_since || !s.roi_flows)) return null;
  const start=sources.map(s=>day(s.roi_since!)).sort()[0];
  const ccy=currency.toUpperCase();
  const reports:PortfolioPeriodResult[]=[];
  for(const source of sources){
    const w=boundary(source,"all",day(date));
    if(!w.fromZero || !w.close || !w.complete || w.open && Number(w.open.amount)!==0) return null;
    const endValue=fx(source,w.end,num(w.close.amount),"RUB",ccy);
    const account=tally(source,{...w,start},ccy,w.flows,0,endValue,true);
    if(account.amount==null) return null;
    reports.push({account,start,end:w.end,currency:ccy,positions:[]});
  }
  const combined=consolidateAccounts(reports);
  return combined.amount==null?null:combined;
}

export function calculatePortfolioPeriod(portfolio:BookPortfolio,period:ResultPeriod="ytd",currency="RUB",asOf=new Date()):PortfolioPeriodResult {
  const requested=day(asOf), ccy=currency.toUpperCase();
  return portfolio.source?.origin==="broker"?brokerResult(portfolio,period,ccy,requested):manualResult(portfolio,period,ccy,requested);
}
