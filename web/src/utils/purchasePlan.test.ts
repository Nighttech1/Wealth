import { describe, expect, it } from "vitest";
import {
  computePlannedAssetMetrics,
  expectedValueFromGrowth,
  growthPercentFromExpectedValue,
  portfolioPlanTotalMetrics,
  purchasePlanMonthLabel,
} from "./purchasePlan";

describe("purchasePlan", () => {
  it("считает прибыль и доходность актива", () => {
    const metrics = computePlannedAssetMetrics({ costRub: 100_000, expectedValueRub: 115_000 });
    expect(metrics.profitRub).toBe(15_000);
    expect(metrics.returnPercent).toBe(15);
  });

  it("пересчитывает ожидаемую стоимость из процента роста", () => {
    expect(expectedValueFromGrowth(200_000, 10)).toBe(220_000);
    expect(growthPercentFromExpectedValue(200_000, 220_000)).toBe(10);
  });

  it("суммирует итоги по портфелю", () => {
    const totals = portfolioPlanTotalMetrics([
      { id: "1", name: "A", costRub: 100_000, expectedValueRub: 110_000 },
      { id: "2", name: "B", costRub: 50_000, expectedValueRub: 60_000 },
    ]);
    expect(totals.totalCost).toBe(150_000);
    expect(totals.totalExpected).toBe(170_000);
    expect(totals.totalProfit).toBe(20_000);
    expect(totals.totalReturnPercent).toBeCloseTo(13.3, 1);
  });

  it("возвращает название текущего месяца", () => {
    expect(purchasePlanMonthLabel(new Date("2026-05-15"))).toBe("Май");
    expect(purchasePlanMonthLabel(new Date("2026-05-15"))).toBe("Май");
  });
});
