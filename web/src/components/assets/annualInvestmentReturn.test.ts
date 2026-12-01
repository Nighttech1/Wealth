import { afterEach, describe, expect, it, vi } from "vitest";
import { saveAssetDetail } from "../../utils/assetDetailStore";
import { Wallet } from "lucide-react";
import type { Balance, Position } from "./BankBalances";
import { portfolioBook } from "./portfolioBook";
import { annualInvestmentReturn, annualMoneyWeightedRate } from "./annualInvestmentReturn";

afterEach(()=>vi.unstubAllGlobals());
const today = new Date("2026-11-30T12:00:00Z");
const brokers = (cost: number, price: number, days: number, key: string):Balance => {
  const p:Position = {kind:"share",uid:key,ticker:key,instrument:key,quantity:"1",price:String(price),currency:"rub",valueRub:String(price),
    annualPayouts:{asOf:"2026-11-30",amounts:{},calendarYear:{complete:true,payments:[]}}};
  return {id:key,name:key,origin:"broker",amount:price,asset_id:null,account_type:null,observed_at:today.toISOString(),positions:[p],roi_complete:true,
    roi_flows:[{at:new Date(+today-days*86400000).toISOString(),kind:"buy",ticker:key,instrument_key:key,currency:"rub",amount:-cost}]};
};

describe("forecast XIRR through December 31",()=>{
  it("reports a median of individual annual rates and a separate pooled rate",()=>{
    const a=brokers(100,130,1095,"A"), b=brokers(1000,1500,365,"B");
    const r=annualInvestmentReturn(portfolioBook([],new Map(),[a,b]),{RUB:1},today);
    expect(r.median).toBeCloseTo((100*Math.expm1(Math.log(1.3)*365/1126)+100*Math.expm1(Math.log(1.5)*365/396))/2,8);
    const growth=1+r.weighted!/100;
    expect(100*growth**(1126/365)+1000*growth**(396/365)).toBeCloseTo(1630,7);
  });
  it("includes the full investment history, reports calendar-year receipts and dates the terminal value in December",()=>{
    const a=brokers(100,100,365,"A");
    const payout={...a.roi_flows![0],kind:"payout" as const,amount:10};
    a.roi_flows!.push({...payout,at:"2025-12-31T04:00:00Z"},{...payout,at:"2026-11-30T09:00:00Z"});
    a.positions![0].annualPayouts!.calendarYear!.payments=[
      {day:"2026-11-30",amounts:{rub:"10"}},{day:"2026-12-30",amounts:{rub:"5"}},
      {day:"2027-12-30",amounts:{rub:"50"}}];
    const r=annualInvestmentReturn(portfolioBook([],new Map(),[a]),{RUB:1},today);
    const growth=1+r.weighted!/100;
    expect([r.received,r.expected,r.lastValuation]).toEqual([10,5,"2026-11-30"]);
    expect(10/growth**(31/365)+10/growth+5/growth**(395/365)+100/growth**(396/365)).toBeCloseTo(100,8);
  });
  it("reports a loss in percent and missing history as missing",()=>{
    const a=brokers(1000,900,365,"A");
    const b=brokers(100,100,365,"B"); b.roi_complete=false;
    const r=annualInvestmentReturn(portfolioBook([],new Map(),[a,b]),{RUB:1},today);
    expect(r.weighted).toBeCloseTo(100*Math.expm1(Math.log(.9)*365/396),8);expect(r.covered).toBe(1);expect(r.eligible).toBe(2);
    expect(annualMoneyWeightedRate([{day:"2026-11-30",amount:200}])).toBeNull();
    expect(annualInvestmentReturn([{id:"manual",title:"Стол",items:[{id:"unknown",valueRub:100,name:"Стол",metric:"",icon:Wallet}],totalRub:100,color:"red"}],{},today).median).toBeNull();
  });
  it.each([
    [100, 0, 100], [100, 30, 70], [100, 130, 0], [0, 30, 0], [-100, -30, -70],
  ])("counts only the outstanding current-month manual plan (%s planned, %s paid)", (plan, fact, outstanding) => {
    const memory = new Map<string,string>();
    vi.stubGlobal("localStorage", {getItem:(k:string)=>memory.get(k) ?? null, setItem:(k:string,v:string)=>memory.set(k,v)});
    const item = {id:"manual", name:"Актив", valueRub:1000, metric:"", icon:Wallet};
    const portfolio = {id:"p", title:"Портфель", totalRub:1000, color:"red", items:[item]};
    const row = {granularity:"month" as const, plan:0, fact:1000, growthFact:0, growthPlan:0, contributionPlan:0};
    saveAssetDetail(item.id, {
      valueRows:[{...row, period:"Окт 2026", contributionFact:1000}, {...row, period:"Ноя 2026", contributionFact:0}],
      profitRows:[{period:"Окт 2026", granularity:"month", plan:300, fact:0},
        {period:"Ноя 2026", granularity:"month", plan, fact}, {period:"Дек 2026", granularity:"month", plan:15, fact:0}],
    });
    const result = annualInvestmentReturn([portfolio], {RUB:1}, today);
    expect([result.covered, result.received, result.expected]).toEqual([1, fact, outstanding + 15]);
    const growth = 1 + result.median! / 100;
    expect((fact + outstanding) / growth**(30/365) + 1015 / growth**(61/365)).toBeCloseTo(1000, 7);
  });
  it("reconciles a manual position and distinguishes confirmed total loss from a missing quote",()=>{
    const memory = new Map<string,string>();
    vi.stubGlobal("localStorage",{getItem:(k:string)=>memory.get(k) ?? null,setItem:(k:string,v:string)=>memory.set(k,v)});
    const item = {id:"qa-manual",name:"Ручная позиция",valueRub:0,metric:"",icon:Wallet};
    const portfolio = {id:"qa",title:"Ручной портфель",totalRub:0,color:"#fff",items:[item]};
    saveAssetDetail(item.id,{profitRows:[],valueRows:[
      {period:"Окт 2026",granularity:"month",fact:1000,plan:0,contributionFact:1000,contributionPlan:0,growthPlan:0,growthFact:0},
      {period:"Ноя 2026",granularity:"month",fact:0,plan:0,contributionFact:0,contributionPlan:0,growthPlan:0,growthFact:-1000},
    ]});
    const measured = annualInvestmentReturn([portfolio],{RUB:1},today);
    expect([measured.median,measured.weighted,measured.covered]).toEqual([-100,-100,1]);
    const unavailable=brokers(100,0,365,"A");
    expect(annualInvestmentReturn(portfolioBook([],new Map(),[unavailable]),{RUB:1},today).median).toBeNull();
  });
  it("recognises legacy identifiers and skips securities transferred in without dated basis",()=>{
    const a=brokers(100,110,365,"A");
    const p=a.positions![0]; p.uid="current-uid"; p.instrument="old-figi";
    a.roi_flows![0].instrument_key="old-figi"; a.roi_flows![0].ticker="";
    const calc=()=>annualInvestmentReturn(portfolioBook([],new Map(),[a]),{RUB:1},today);
    expect(calc().median).toBeCloseTo(100*Math.expm1(Math.log(1.1)*365/396),8);
    a.roi_flows![0].instrument_key=null;a.roi_flows![0].ticker="A";
    expect(calc().median).toBeCloseTo(100*Math.expm1(Math.log(1.1)*365/396),8);
    a.roi_flows!.push({...a.roi_flows![0],kind:"transfer",instrument_key:null,ticker:"A"});
    expect(calc().median).toBeNull();
    a.roi_flows![1].ticker="";a.roi_flows![1].instrument_key="unresolved-transfer";
    expect(calc().median).toBeNull();
  });
  it("declines non-investment roots and discloses missing payout calendars",()=>{
    expect(annualMoneyWeightedRate([{day:"2021-01-01",amount:-100},{day:"2022-01-01",amount:400},
      {day:"2023-01-01",amount:-600},{day:"2024-01-01",amount:300}])).toBeNull();
    const a=brokers(100,110,365,"A"); delete a.positions![0].annualPayouts;
    expect(annualInvestmentReturn(portfolioBook([],new Map(),[a]),{RUB:1},today).incomplete).toBe(1);
  });
});

it("uses one common year-end horizon and discloses value and count coverage",()=>{
  const [a,b,c,d] = [102,110,130,58].map((value,i)=>brokers(100,value,334,String(i)));
  delete d.positions![0].annualPayouts;
  for (const account of [a,b,c,d]) account.roi_flows![0].at="2025-12-31T12:00:00Z";
  const estimate=annualInvestmentReturn(portfolioBook([],new Map(),[a,b,c,d]),{RUB:1},today);
  expect(estimate.median).toBeCloseTo(10,8);
  expect([estimate.covered,estimate.eligible,estimate.incomplete,estimate.valueCoverage]).toEqual([3,4,1,85.5]);
});

it("replaces the terminal bond value with its redemption when it matures before year-end",()=>{
  const account=brokers(100,95,365,"Bond");
  const bond=account.positions![0];
  bond.kind="bond";
  bond.bondProjection={asOf:"2026-11-30",terms:{currency:"rub",maturity:"2026-12-15",
    payments:[{day:"2026-12-15",amount:"2"},{day:"2026-12-15",amount:"100"}]}};
  bond.annualPayouts!.calendarYear!.payments=[{day:"2026-12-15",amounts:{rub:"2"}}];
  const estimate=annualInvestmentReturn(portfolioBook([],new Map(),[account]),{RUB:1},today);
  expect(estimate.expected).toBe(2);
  expect(estimate.median).toBeCloseTo(100*Math.expm1(Math.log(1.02)*365/380),8);
});

it("uses the year's amortization and coupon without requiring later unknown coupons",()=>{
  const account=brokers(100,95,365,"B");
  const p=account.positions![0];
  p.kind="bond";p.price="94";p.accrued="1";
  p.bondProjection={asOf:"2026-11-30",nominal:"100",currency:"rub",terms:null,
    yearEnd:{through:"2026-12-31",principal:[{day:"2026-12-15",amount:"20"}],
      coupons:{accruedAtEnd:"0.5",payments:[{day:"2026-12-15",amount:"3"}]}}};
  p.annualPayouts!.calendarYear!.payments=[{day:"2026-12-15",amounts:{rub:"3"}}];
  const calc=()=>annualInvestmentReturn(portfolioBook([],new Map(),[account]),{RUB:1},today);
  const r=calc();
  expect(r.covered).toBe(1);
  const growth=1+r.median!/100;
  expect(23/growth**(380/365)+(94*.8+.5)/growth**(396/365)).toBeCloseTo(100,7);
  p.bondProjection.yearEnd!.principal=null;
  expect(calc().rows[0].reason).toContain("амортизация");
});
