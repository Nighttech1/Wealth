import { expect, it } from "vitest";
import type { Balance, Position } from "./BankBalances";
import { actualPositionReturns } from "./annualInvestmentReturn";
import { calculatePortfolioPeriod } from "./periodResult";
import { portfolioBook } from "./portfolioBook";

it("uses the actual March close regardless of expected dividends and year-end assumptions",()=>{
  const share:Position = {uid:"stock", instrument:"STOCK", ticker:"STOCK", name:"Тестовая акция", kind:"share",
    quantity:"1", price:"110", currency:"rub", valueRub:"110",
    annualPayouts:{asOf:"2026-03-31",amounts:{},calendarYear:{complete:true,payments:[
      {day:"2026-12-01",amounts:{rub:"500"}},
    ]}}};
  const source:Balance = {id:"broker:test",name:"Тест",origin:"broker",amount:110,account_type:null,asset_id:null,
    observed_at:"2026-03-31T12:00:00Z",positions:[share],roi_complete:true,roi_since:"2025-01-01",
    month_ends:{"2026-02":{amount:100,observed_at:"2026-02-28T20:00:00Z",positions:[{...share,price:"100",valueRub:"100"}]}},
    roi_flows:[
      {at:"2026-03-15T12:00:00Z", amount:2,currency:"rub",kind:"payout",ticker:"STOCK",instrument_key:"stock"},
      {at:"2026-04-02T12:00:00Z",amount:50,currency:"rub",kind:"payout",ticker:"STOCK",instrument_key:"stock"},
    ]};
  const book=portfolioBook([],new Map(),[source]);
  const reports=book.map(p=>calculatePortfolioPeriod(p,"month","RUB",new Date("2026-03-31T18:00:00Z")));
  const returns=actualPositionReturns(book,reports);
  expect(returns.covered).toBe(1);
  expect(returns.rows[0]).toMatchObject({from:"2026-03-01",through:"2026-03-31",value:110});
  const fact=reports[0].positions[0];
  expect(fact.investorFlows.map(f=>[f.day,f.amount])).toEqual([
    ["2026-02-28",-100],["2026-03-15",2],["2026-03-31",110],
  ]);
  expect(returns.median).toBe(fact.annualRate);
});
