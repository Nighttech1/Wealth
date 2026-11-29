import { describe, expect, it } from "vitest";
import { combineReturns, type DynamicsColumn } from "../../utils/assetDynamics";
import type { Balance, Position, RoiFlow } from "./BankBalances";
import { brokerDynamicsReturn } from "./brokerDynamicsReturn";
import { portfolioBook } from "./portfolioBook";

const stock: Position = {uid:"uid",ticker:"QA",instrument:"QA",quantity:"2",kind:"share",price:"50",currency:"rub"};
const months = (...ids:string[]):DynamicsColumn => ({id:ids.join(","),label:"",calendarMonths:ids.map(id=>({
  id,label:id,year:Number(id.slice(0,4)),month:Number(id.slice(-2))-1,monthName:"",
}))});
const nov = months("2026-11");
const sample = (at:string, amount:number, positions:Position[]) => ({observed_at:at,amount,positions});
const movement = (at:string,kind:RoiFlow["kind"],amount:number):RoiFlow => ({
  at,kind,amount,currency:"rub",ticker:"QA",instrument_key:"uid",
});
const source:Balance = {id:"broker:qa",name:"QA",origin:"broker",account_type:null,asset_id:null,
  ...sample("2026-11-29T11:45:00Z",140,[stock]),roi_since:"2025-12-01T00:00:00Z",income_since:"2025-12-01",
  month_ends:{"2026-10":sample("2026-10-31T10:00:00Z",100,[stock])},roi_flows:[]};
function read(account:Balance, entire=false, period=nov) {
  const [book] = portfolioBook([],new Map(),[account]);
  return brokerDynamicsReturn(account,book.items,period,entire);
}

describe("observed ROI in dynamics", () => {
  it("uses returns at the measurement timestamps; deposits/withdrawals are external and payouts stay inside the account",()=>{
    const account = {...source,roi_flows:[
      movement("2026-10-31T10:00:00Z","deposit",5000), // Already included in opening.
      movement("2026-11-04T10:00:00Z","deposit",80),
      movement("2026-11-14T10:00:00Z","withdrawal",-45),
      movement("2026-11-20T10:00:00Z","payout",5),
      movement("2026-11-29T11:46:00Z","deposit",4000),
    ]};
    expect(read(account,true)).toMatchObject({gain:5,invested:180});
    expect(read(account)).toMatchObject({gain:5,invested:100});
  });

  it("allows losses on a security, ignores future yields, and rejects an unpriced zero",()=>{
    const account = {...source,positions:[{...stock,price:"40"}],roi_flows:[
      movement("2026-11-05T10:00:00Z","payout",2),
    ]};
    expect(read(account)).toMatchObject({profitability:-18,gain:-18,invested:100});
    expect(read({...account,positions:[{...stock,price:null,valueRub:"0"}]}).profitability).toBeNull();
    expect(read({...account,amount:0},true).profitability).toBeNull();
  });

  it("measures the first month's growth after the first observation and keeps one observed point at zero",()=>{
    const first = sample("2026-11-22T10:00:00Z",120,[{...stock,price:"45"}]);
    const account = {...source,month_ends:{},month_starts:{"2026-11":first},
      roi_flows:[movement("2026-11-20T10:00:00Z","payout",50),movement("2026-11-25T10:00:00Z","payout",2)]};
    expect(read(account)).toMatchObject({gain:12,invested:90});
    expect(read({...account,month_starts:{}})).toMatchObject({gain:0,invested:100});
    expect(read({...account,roi_flows:undefined}).profitability).toBeNull();
  });

  it("measures a verified new position from purchases; never substitutes lifetime gains for the calendar year",()=>{
    const account = {...source,month_ends:{},roi_complete:true,roi_flows:[
      movement("2026-11-05T10:00:00Z","buy",-80),movement("2026-11-10T10:00:00Z","payout",4)]};
    expect(read(account)).toMatchObject({gain:24,invested:80,profitability:30});
    const year = months(...Array.from({length:12},(_,i)=> "2026-"+String(i+1).padStart(2,"0")));
    expect(read(account,false,year)).toMatchObject({gain:24,invested:80});
    const unknown = {...account,roi_flows:[movement("2025-10-11T00:00:00Z","buy",-20),...account.roi_flows]};
    expect(read(unknown,false,year)).toMatchObject({gain:0,invested:100});
    expect(read(source,false,months("2026-12")).profitability).toBeNull();
  });

  it("uses the first priced daily holding even when the account's first snapshot had no prices or holdings",()=>{
    const held = {...stock,figi:"FIGI_QA",price:"60"};
    const legacy = {...stock,uid:undefined,ticker:undefined,instrument:"FIGI_QA",price:"50",observed_at:"2026-11-23T12:00:00Z"};
    const first = sample("2026-11-20T10:00:00Z",100,[]);
    const account = {...source,positions:[held],month_ends:{},month_starts:{"2026-11":first},
      position_starts:{"2026-11":[legacy]},roi_flows:[
        {...movement("2026-11-24T11:00:00Z","payout",100),instrument_key:null,ticker:""},
        {...movement("2026-11-24T12:00:00Z","fee",-5),instrument_key:null,ticker:""},
        movement("2026-11-25T11:00:00Z","payout",2)]};
    expect(read(account)).toMatchObject({profitability:22,gain:22,invested:100,
        roiBasis:"с первой оценки 23.11 · без нераспределённых операций счёта"});
    expect(read(account,false,months("2026-01","2026-11"))).toMatchObject({profitability:22});
    expect(read({...account,position_starts:{}})).toMatchObject({gain:0,roiBasis:"с первой оценки 29.11"});
    const conflict = {...legacy,uid:"DIFFERENT",figi:"FIGI_DIFFERENT",ticker:"QA"};
    expect(read({...account,position_starts:{"2026-11":[conflict]}})).toMatchObject({gain:0});
  });

  it("aggregates by exposed capital and labels partial coverage",()=>{
    expect(combineReturns([{...read(source),gain:-20,invested:100},{...read(source),gain:30,invested:400},
      {profit:null,profitability:null}])).toMatchObject({profitability:2,roiBasis:"учтено 2 из 3"});
  });
});
