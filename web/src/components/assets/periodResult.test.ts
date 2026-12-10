import { Wallet } from "lucide-react";
import { describe, expect, it } from "vitest";
import type { Balance, Position, RoiFlow } from "./BankBalances";
import { portfolioBook, type BookPortfolio } from "./portfolioBook";
import { brokerLifetimeResult, calculatePortfolioPeriod, consolidateAccounts } from "./periodResult";
import { uniqueAnnualRate } from "./periodResultRates";
import { saveAssetDetail } from "../../utils/assetDetailStore";

const today=new Date("2026-12-01T12:00:00Z");
const pos=(quantity:string,price:string|null):Position=>({kind:"share",instrument:"asset",uid:"asset",ticker:"STOCK",name:"Бумага",quantity,price,currency:"rub"});
const flow=(kind:RoiFlow["kind"],amount:number,extra:Partial<RoiFlow>={}):RoiFlow=>({at:"2026-06-01T12:00:00Z",kind,amount,currency:"rub",instrument_key:"asset",ticker:"STOCK",...extra});
function source(open:Position[],close:Position[],flows:RoiFlow[]):Balance {
  return {id:"broker:test",name:"Счёт",origin:"broker",account_type:null,asset_id:null,observed_at:today.toISOString(),amount:0,positions:close,
    roi_complete:true,roi_since:"2025-01-01",roi_flows:flows,month_ends:{"2025-12":{observed_at:"2025-12-31T20:59:59Z",amount:100000,positions:open}}};
}
function report(s:Balance,ccy="RUB") {return calculatePortfolioPeriod(portfolioBook([],new Map(),[s])[0],"ytd",ccy,today);}
describe("факт позиций из датированных операций",()=>{
  it.each([[2000,-3000,"negative"],[8000,3000,"positive"]])("дивиденд %s не зависит от прогноза",(pay,result,status)=>{
    const s=source([pos("10","10000")],[pos("10","9500")],[flow("payout",Number(pay))]);
    let r=report(s).positions[0];
    expect(r).toMatchObject({amount:result,percent:Number(result)/1000,status,received:pay,priceChange:-5000});
    s.positions![0].annualPayouts={asOf:"2026-11-30",amounts:{rub:"5000"}};
    r=report(s).positions[0];expect(r.amount).toBe(result);
  });
  it("учитывает НКД с обеих сторон, полученный купон и ровно одну комиссию",()=>{
    const s=source([{...pos("1","980"),kind:"bond",accrued:"15"}],[{...pos("1","970"),kind:"bond",accrued:"5"}],
      [flow("payout",40,{operation_type:"OPERATION_TYPE_COUPON"}),flow("fee",-2,{operation_type:"OPERATION_TYPE_BROKER_FEE"})]);
    expect(report(s).positions[0]).toMatchObject({opening:995,closing:975,received:40,coupons:40,fees:2,accruedChange:-10,amount:18});
    delete s.positions![0].accrued;
    expect(report(s).positions[0].amount).toBeNull();
  });
  it("считает внешний взнос отдельно и не приписывает прибыль рыночному росту остатка",()=>{
    const s=source([],[],[flow("deposit",50000,{instrument_key:null,ticker:""})]); s.amount=148000;
    const r=report(s);expect(r.account).toMatchObject({opening:100000,deposits:50000,withdrawals:0,closing:148000,amount:-2000,percent:null});
    expect(consolidateAccounts([r]).amount).toBe(-2000);
  });
  it("нейтрализует парные переводы между своими счетами только внутри консолидации",()=>{
    const a=source([],[],[flow("withdrawal",-500,{instrument_key:null,ticker:"",operation_type:"OPERATION_TYPE_TRANS_IIS_BS"})]);
    const b=source([],[],[flow("deposit",500,{instrument_key:null,ticker:"",operation_type:"OPERATION_TYPE_TRANS_IIS_BS"})]);
    a.amount=99500;b.amount=100500;b.id="broker:second";
    expect(consolidateAccounts([report(a),report(b)])).toMatchObject({amount:0,deposits:0,withdrawals:0,percent:0});
    expect(report(b).account.deposits).toBe(500);
  });
  it("оставляет частичные продажи, раскрывает полностью закрытую позицию",()=>{
    const a=source([pos("10","100")],[pos("6","90")],[flow("sell",480,{quantity:4,execution_price:"120",execution_currency:"rub"})]);
    expect(report(a).positions[0]).toMatchObject({amount:20,sales:480,method:"TWR",closed:false});
    expect(report(a).positions[0].percent).toBeCloseTo(-10);
    a.roi_flows!.push(flow("sell",540,{at:"2026-07-01T12:00:00Z",quantity:6,execution_price:"90",execution_currency:"rub"}));
    a.positions=[];expect(report(a).positions[0]).toMatchObject({amount:20,closed:true,closing:0});
  });
  it("отличает пропуск оценки от подтверждённого списания единиц",()=>{
    const s=source([pos("1","1000")],[pos("1",null)],[]);
    expect(report(s).positions[0]).toMatchObject({amount:null,status:"unknown"});
    s.positions=[];expect(report(s).positions[0].amount).toBeNull();
    s.roi_flows=[flow("sell",0,{operation_type:"OPERATION_TYPE_BOND_REPAYMENT_FULL",quantity:1})];
    expect(report(s).positions[0]).toMatchObject({closed:true,amount:-1000,percent:-100,annualRate:-100});
  });
  it("исключает старую покупку, не подменяет старт отсутствующего года первой попавшейся оценкой",()=>{
    const s=source([pos("1","1000")],[pos("1","1050")],[flow("buy",-885,{at:"2025-10-20T12:00:00Z"})]);
    expect(report(s).positions[0]).toMatchObject({amount:50,purchases:0,percent:5});
    delete s.month_ends;expect(report(s).positions[0].amount).toBeNull();
  });
  it("переоценивает валютный остаток в валюте отчёта и оставляет локальный итог",()=>{
    const cash={...pos("100","1"),instrument:"USD",uid:"USD",kind:"available_cash",currency:"usd"};
    const s=source([cash],[cash],[]);s.fx_by_day={"2025-12-31":{USD:90},"2026-12-01":{USD:92}};
    expect(report(s).positions[0]).toMatchObject({amount:200,fxEffect:200,localCurrency:"USD",localAmount:0});
    expect(report(s,"USD").positions[0]).toMatchObject({amount:0,rubAmount:200,status:"zero"});
  });
  it("оценивает перенос на дату операции, не подставляет нулевой payment вместо оценки",()=>{
    const s=source([pos("2","100")],[pos("3","110")],[flow("transfer",0,{operation_type:"OPERATION_TYPE_INPUT_SECURITIES",transfer_currency:"rub",transfer_value:100})]);
    expect(report(s).positions[0]).toMatchObject({amount:30,deposits:100});
    s.roi_flows![0].transfer_value=null;expect(report(s).positions[0].amount).toBeNull();
  });
  it("знак определяется после округления до копейки",()=>{
    expect(report(source([pos("1","100")],[pos("1","99.996")],[])).positions[0].status).toBe("zero");
  });
  it("разбивает продажу FIFO по исполненным партиям при полной истории",()=>{
    const s=source([],[pos("5","115")],[flow("buy",-1000,{quantity:10,at:"2026-01-01T12:00:00Z"}),
      flow("buy",-600,{quantity:5,at:"2026-02-01T12:00:00Z"}),flow("sell",1100,{quantity:10})]);
    s.roi_since="2026-01-01";s.month_ends={};
    const r=calculatePortfolioPeriod(portfolioBook([],new Map(),[s])[0],"all","RUB",today).positions[0];
    expect(r).toMatchObject({amount:75,fifoRealized:100,fifoCostRemaining:600});
  });
  it("капитализированный процент по вкладу не удваивается",()=>{
    const store=new Map<string,string>();
    const old=globalThis.localStorage;
    Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)}});
    const base={granularity:"month" as const,plan:0,fact:50000,growthFact:0,growthPlan:0,contributionPlan:0,contributionFact:0};
    try {
      saveAssetDetail("deposit",{valueRows:[{...base,period:"Дек 2025"},{...base,period:"Янв 2026",fact:50500}],
        profitRows:[{...base,period:"Янв 2026",fact:500}]});
      const p:BookPortfolio={id:"manual",title:"Вклады",totalRub:50500,color:"",items:[{id:"deposit",assetKind:"Вклады",name:"Вклад",metric:"",icon:Wallet,valueRub:50500}]};
      expect(calculatePortfolioPeriod(p,"ytd","RUB",new Date("2026-01-31T12:00:00Z")).positions[0]).toMatchObject({amount:500,received:500,priceChange:0});
    } finally {Object.defineProperty(globalThis,"localStorage",{configurable:true,value:old});}
  });
  it("отклоняет несколько корней и отсутствие решения XIRR",()=>{
    expect(uniqueAnnualRate([{day:"2021-01-01",amount:-100},{day:"2022-01-01",amount:230},{day:"2023-01-01",amount:-132}])).toBeNull();
    expect(uniqueAnnualRate([{day:"2025-01-01",amount:-100},{day:"2026-01-01",amount:-5}])).toBeNull();
    expect(uniqueAnnualRate([{day:"2025-01-01",amount:-100},{day:"2026-01-01",amount:110}])).toBeCloseTo(10);
  });
});

it("consolidates different broker inception dates only with complete external cash flows",()=>{
  const a=source([],[],[flow("deposit",1000,{at:"2025-12-01T12:00:00Z"})]);
  const b=source([],[],[flow("deposit",500,{at:"2026-06-01T12:00:00Z"})]);
  a.roi_since="2025-12-01";b.roi_since="2026-06-01";a.amount=1100;b.amount=550;b.id="second";
  const calc=()=>brokerLifetimeResult(portfolioBook([],new Map(),[a,b]),"RUB",today);
  expect(calc()).toMatchObject({amount:150,opening:0,closing:1650,deposits:1500});
  expect(calc()?.annualRate).toBeGreaterThan(10);
  b.roi_complete=false;
  expect(calc()).toBeNull();
});

it("dates December's opening valuation on the November observation and reports both return horizons", () => {
  const s = source([],[],[]);
  s.observed_at = "2026-12-08T12:00:00Z";
  s.month_ends = {"2026-11": {observed_at:"2026-11-30T20:59:59Z",amount:100000,positions:[]}};
  s.amount = 97844.39;
  const r = calculatePortfolioPeriod(portfolioBook([],new Map(),[s])[0],"month","RUB",new Date(s.observed_at)).account;
  expect(r.investorFlows.map(f=>f.day)).toEqual(["2026-11-30","2026-12-08"]);
  expect(r.annualRate).toBeCloseTo(-63,1);
  expect(r.percent).toBeCloseTo(-2.156,2);
  expect(r.amount).toBe(-2155.61);
});

it("does not recreate an annual rate when consolidated flows have estimated dates", () => {
  const a=source([],[],[]);
  const b=source([],[],[]);
  a.amount=b.amount=101000;
  const exact=report(a), estimated=report(b);
  estimated.account.exactFlowDates=false;
  estimated.account.annualRate=null;
  expect(consolidateAccounts([exact,estimated]).annualRate).toBeNull();
});

it("recovers a zero opening from executions reconciled to the closing quantity",()=>{
  const s=source([],[pos("3","110")],[flow("buy",-300,{quantity:3})]);
  delete s.month_ends;
  s.roi_complete=false;
  expect(report(s).positions[0]).toMatchObject({opening:0,closing:330,amount:30});
  s.positions=[pos("4","110")];
  expect(report(s).positions[0].amount).toBeNull();
  s.positions=[pos("3","110")];
  s.roi_since="2026-03-01";
  expect(report(s).positions[0].amount).toBeNull();
});

it("uses the confirmed ruble mark for shares when a unit price is missing",()=>{
  const s=source([{...pos("1",null),valueRub:"90"}],[{...pos("1",null),valueRub:"100"}],[]);
  expect(report(s).positions[0]).toMatchObject({opening:90,closing:100,amount:10});
});
