import { describe, expect, it, vi } from "vitest";
import { saveAssetDetail } from "../../utils/assetDetailStore";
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
  it("reports cash credited and charged, irrespective of funding, trades and changes in market value",() => {
    const cash = {"2026-10": {income:20}, "2026-11": {deposit:20000, withdrawal:1500, income:95.91, expense:27.32}};
    for (const amount of [70000,128000]) {
      const [income,expense] = lines({...account, amount, budget_cash:cash});
      expect([income.months[nov], expense.months[nov]]).toEqual([95.91, 27.32]);
      expect(income.months[nov-1]).toBe(20);
    }
    expect(lines({...account,budget_cash:{"2026-11":{deposit:5000}}}).map(r=>r.months[nov])).toEqual([0,0]);
    expect(lines({...account,budget_cash:{"2026-11":{expense:null}}})[1].months[nov]).toBeNull();
  });
  it("uses only manually entered payments and charges for owner portfolios", () => {
    const store = new Map<string,string>();
    vi.stubGlobal("localStorage", {getItem:(k:string)=>store.get(k) ?? null, setItem:(k:string,v:string)=>store.set(k,v)});
    try {
      for (const [id, fact] of [["manual-income", 58.22], ["manual-cost", -7.94]] as const) {
        saveAssetDetail(id, {valueRows:[{period:"Ноя 2026",granularity:"month",plan:100,fact:100,
          growthPlan:0,growthFact:-1600,contributionPlan:0,contributionFact:5000}],
          profitRows:[{period:"Ноя 2026",granularity:"month",plan:900,fact}]});
      }
      const base=portfolioBook([],new Map(),[account])[0]!;
      const portfolio={...base,source:undefined,items:["manual-income","manual-cost"].map(id=>({...base.items[0]!,id}))};
      expect(portfolioBudgetLines([portfolio],2026,"2026-11").map(r=>r.months[nov])).toEqual([58.22,7.94]);
    } finally { vi.unstubAllGlobals(); }
  });
  it("places both rows before their fallback and does not count future months",() => {
    const template=(id:string,kind:"section"|"line"):BudgetTableRow=>({id,label:id,kind,indent:kind==="section"?0:1,months:Array(12).fill(null)});
    const base=[template("income","section"),template("inc-unmapped","line"),template("expenses","section"),template("exp-unmapped","line")];
    const result=withPortfolioLines(base,lines({...account,budget_cash:{"2026-11":{income:101,expense:45}}}));
    expect(result.filter(r=>r.kind==="section").map(r=>r.months[nov])).toEqual([null,null,null]);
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
