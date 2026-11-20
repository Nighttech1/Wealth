import { describe, expect, it } from "vitest";
import {
  calcPointOverPeriodChange,
  calcSumOverPeriodChange,
  formatPercentChange,
} from "./percentChange";

describe("percentChange", () => {
  const series = [100, 110, 105, 120, 130, 140];

  it("считает точечное изменение месяц к месяцу", () => {
    const change = calcPointOverPeriodChange(series, 1);
    expect(change).toBeCloseTo(7.69, 1);
  });

  it("считает суммарное изменение за квартал", () => {
    const long = Array.from({ length: 12 }, (_, i) => 100 + i * 10);
    const change = calcSumOverPeriodChange(long, 3);
    expect(change).not.toBeNull();
    expect(change!).toBeGreaterThan(0);
  });

  it("форматирует знак плюса", () => {
    expect(formatPercentChange(5.2)).toBe("+5.2%");
    expect(formatPercentChange(-3.1)).toBe("-3.1%");
  });
});
