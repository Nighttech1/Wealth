import { describe, expect, it } from "vitest";
import { buildAssetSeriesChartData, buildPortfolioValueChartData } from "./assetChart";
import type { PortfolioValueRow } from "../types/assetPortfolio";

const rows = [
  { period: "Янв", granularity: "month" as const, plan: 10, fact: 8 },
  { period: "Фев", granularity: "month" as const, plan: 20, fact: 15 },
  { period: "Мар", granularity: "month" as const, plan: 30, fact: 25 },
];

describe("buildAssetSeriesChartData", () => {
  it("period mode — значения за период, не накопление", () => {
    const data = buildAssetSeriesChartData(rows, "all", "period");
    expect(data[0]!.periodActual).toBe(8);
    expect(data[1]!.periodActual).toBe(15);
    expect(data[2]!.periodActual).toBe(25);
    expect(data[2]!.cumulativeActual).toBe(25);
  });

  it("cumulative mode — накопительные значения", () => {
    const data = buildAssetSeriesChartData(rows, "all", "cumulative");
    expect(data[0]!.cumulativeActual).toBe(8);
    expect(data[2]!.cumulativeActual).toBe(48);
  });
});

describe("buildPortfolioValueChartData", () => {
  it("показывает план и нарастающие пополнения", () => {
    const rows: PortfolioValueRow[] = [
      {
        period: "Июн 2026",
        granularity: "month",
        plan: 150_000,
        fact: 0,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 10_000,
        contributionFact: 0,
      },
      {
        period: "Июл 2026",
        granularity: "month",
        plan: 160_000,
        fact: 0,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 5_000,
        contributionFact: 0,
      },
    ];
    const data = buildPortfolioValueChartData(rows, "all");
    expect(data[0]!.value).toBe(150_000);
    expect(data[0]!.contributions).toBe(10_000);
    expect(data[1]!.contributions).toBe(15_000);
  });
});
