import { describe, expect, it } from "vitest";
import { portfolioBook } from "../assets/portfolioBook";
import type { Balance } from "../assets/BankBalances";
import { portfolioBudgetLines, withPortfolioLines } from "./portfolioBudget";
import type { BudgetTableRow } from "../../data/budget2025";

const nov = 9;
const account:Balance = {id:"broker:a",name:"ИИС",amount:108000,asset_id:null,account_type:null,origin:"broker",
  observed_at:"2026-11-28T10:00:00Z",roi_complete:true,roi_since:"2026-01-01",
  month_ends:{"2026-10":{amount:100000,positions:[],observed_at:"2026-10-31T20:00:00Z"}},roi_flows:[]};
function lines(source:Balance, year=2026) {
  return portfolioBudgetLines(portfolioBook([],new Map(),[source]),year,"2026-11");
}
describe("portfolio cash in the personal budget",() => {
  it("counts monthly profit whether it stays invested or is withdrawn, and funding only once",() => {
    const source:Balance={...account, budget_cash:{"2026-11":{deposit:20000,withdrawal:20000}},
      roi_flows:[["deposit",20000],["buy",-20000],["sell",28000],["withdrawal",-20000]].map(([kind,amount])=>({
        kind:kind as "deposit"|"buy"|"sell"|"withdrawal",at:"2026-11-20T20:00:00Z",amount,currency:"rub",ticker:"",instrument_key:null}))};
    const [inc,exp]=lines(source);
    expect([inc.months[nov],exp.months[nov]]).toEqual([8000,20000]);
    // Retaining the 20,000 withdrawal in the account raises its ending value by 20,000.
    const retained={...source,amount:128000,roi_flows:source.roi_flows!.filter(f=>f.kind!=="withdrawal"),
      budget_cash:{"2026-11":{deposit:20000}}};
    expect(lines(retained)[0].months[nov]).toBe(8000);
    expect(lines({...retained,amount:117000})[0].months[nov]).toBe(-3000);
    expect(lines({...source,budget_cash:{"2026-11":{deposit:null}}})[1].months[nov]).toBeNull();
  });
  it("places both rows before their fallback and does not count future months",() => {
    const template=(id:string,kind:"section"|"line"):BudgetTableRow=>({id,label:id,kind,indent:kind==="section"?0:1,months:Array(12).fill(null)});
    const base=[template("income","section"),template("inc-unmapped","line"),template("expenses","section"),template("exp-unmapped","line")];
    const result=withPortfolioLines(base,lines(account));
    expect(result.map(r=>r.id)).toEqual(["income","portfolio:in:broker:a","inc-unmapped","expenses","portfolio:out:broker:a","exp-unmapped","budget:balance"]);
    expect(result[1].months[10]).toBeNull();
    expect(base).toHaveLength(4);
  });
});

it("omits card balances from budget portfolio lines while keeping a same-bank brokerage",()=>{
  const cards = ["vtb","tbank"].map(origin=>({...account,id:origin+":card",name:"Банковский счёт",origin}));
  const broker={...account,name:"ВТБ Инвестиции"};
  const result=portfolioBudgetLines(portfolioBook([],new Map(),[...cards,broker]),2026,"2026-11");
  expect(result.map(r=>r.id)).toEqual(["portfolio:in:broker:a","portfolio:out:broker:a"]);
  const section=(id:string):BudgetTableRow=>({id,label:id,kind:"section",indent:0,months:Array(12).fill(null)});
  const stale={...result[0]!,id:"portfolio:in:vtb:card",label:"Карта ВТБ"};
  const before=[section("income"),stale,result[0]!,section("expenses"),result[1]!];
  const merged=withPortfolioLines(before,result);
  expect(merged.filter(row=>row.id.startsWith("portfolio:")).map(r=>r.id)).toEqual(result.map(r=>r.id));
  expect(withPortfolioLines(merged,result)).toEqual(merged);
});
