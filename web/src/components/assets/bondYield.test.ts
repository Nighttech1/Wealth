import { describe, expect, it } from "vitest";
import type { Holding } from "./portfolioBook";
import { bondQuote, bondYield } from "./bondYield";

describe("bond quote conventions and dated YTM", () => {
  it("uses residual face for point quotes and leaves portfolio MoneyValue in money", () => {
    const holding = {price:"588", currency:"rub", bondProjection:{currency:"RUB",nominal:"600"}} as Holding;
    expect(bondQuote(holding)).toEqual({clean:588,points:98});
    expect(bondQuote({...holding,currency:"USD"})).toEqual({clean:588,points:null});
  });
  it("includes NKD at entry and reports a reason for incomplete or stale cash flows", () => {
    const item = {price:"980",accrued:"15",currency:"rub",bondProjection:{asOf:"2026-01-01",
      terms:{currency:"rub",maturity:"2027-01-01",payments:[{day:"2027-01-01",amount:"1040"}]}}} as Holding;
    expect(bondYield(item,"2026-01-01T18:00:00Z").rate).toBeCloseTo(100*(1040/995-1),8);
    expect(bondYield(item,"2026-01-02T18:00:00Z").rate).toBeNull();
    expect(bondYield({...item,accrued:undefined},"2026-01-01T18:00:00Z").reason).toContain("НКД");
    expect(bondYield({...item,bondProjection:{asOf:"2026-01-01",terms:null,reason:"плавающий купон"}}).reason).toBe("плавающий купон");
  });
});
