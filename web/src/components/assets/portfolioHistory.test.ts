import { expect, it } from "vitest";
import type { Balance } from "./BankBalances";
import { portfolioHistory } from "./portfolioHistory";

const source:Balance = {
  origin:"broker",id:"account",name:"Счёт",amount:110,observed_at:"2026-12-09T12:00:00Z",asset_id:null,account_type:null,
  income_since:"2026-11-01",value_history:{"2026-12-05":100,"2026-12-08":null,"2026-12-09":110},
  payouts:[
    {day:"2026-12-06",month:"2026-12",kind:"OPERATION_TYPE_COUPON",instrument_key:null,ticker:"",currency:"usd",amount:"2"},
    {day:"2026-12-06",month:"2026-12",kind:"OPERATION_TYPE_BOND_TAX",instrument_key:null,ticker:"",currency:"rub",amount:"-5"},
    {day:"2026-12-10",month:"2026-12",kind:"OPERATION_TYPE_COUPON",instrument_key:null,ticker:"",currency:"rub",amount:"100"},
  ],
  fx_by_day:{"2026-12-06": {USD:90}},
};
it("adds received payouts once at the historical exchange rate and preserves missing prices",()=>{
  const {points}=portfolioHistory([source],"RUB","month");
  expect(points.map(({total,assets,payouts})=>[total,assets,payouts])).toEqual([
    [100,100,0], [null,null,180], [290,110,180],
  ]);
});
it("requires comparable daily marks and complete payout coverage across accounts",()=>{
  const separate={...source,income_since:"2026-12-09",value_history:{"2026-12-05":50,"2026-12-09":60}};
  const {points}=portfolioHistory([source,separate],"RUB","month");
  expect(points[1]).toMatchObject({assets:null,payouts:null,total:null});
  expect(points[2]).toMatchObject({assets:170,payouts:null,total:null});
});
