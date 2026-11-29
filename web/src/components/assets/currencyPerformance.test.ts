import { describe, expect, it } from "vitest";
import { portfolioBook } from "./portfolioBook";
import { holdingPerformance } from "./portfolioPerformance";
import { valuation } from "../../context/ValuationContext";
import type { Balance } from "./BankBalances";

const rates = { RUB: 1, USD: 100, EUR: 125 };
const source: Balance = {
  id:"broker:fx", name:"Test", asset_id:null, account_type:null,
  amount:"11880", origin:"broker", observed_at:"2026-11-29T00:00:00Z",
  positions:[{instrument:"USD", kind:"available_cash", quantity:"120", price:"99", currency:"rub",
    cashUnitCosts:{RUB:String(10400 / 120), EUR:String(112 / 120)}}],
};

describe("open cash exchange return", () => {
  for (const [currency, expected] of [["RUB",1600], ["EUR",-16], ["USD",0]] as const) {
    it("uses the current quote and dated acquisition costs in "+currency, () => {
      const [book] = portfolioBook([],new Map(),[source],rates,currency);
      const pos = book.items[0];
      expect(pos.valueRub).toBe(12000);
      expect(book.totalRub).toBe(11880);
      const fx = valuation({currency, rates, date:"2026-11-29", stale:false});
      const result = holdingPerformance(book, [pos], fx.convert);
      expect(result.price.amount).toBeCloseTo(expected, 6);
      expect(result.total.amount).toBeCloseTo(expected, 6);
      expect(result.total.percent).toBeCloseTo(100 * expected / result.basis!, 6);
      expect(Number(pos.price)*Number(pos.quantity)).toBeCloseTo(fx.convert(pos.valueRub, "RUB")!, 6);
    });
  }
  it("keeps the value but withholds the result for an unknown acquisition cost", () => {
    const incomplete={...source,positions:source.positions!.map(p=>({...p,cashUnitCosts:undefined}))};
    const [book] = portfolioBook([],new Map(),[incomplete],rates,"EUR");
    const fx=valuation({currency:"EUR",rates,date:null,stale:false});
    expect(book.items[0].valueRub).toBe(12000);
    expect(holdingPerformance(book, book.items,fx.convert).total).toEqual({amount:null,percent:null});
  });
});
