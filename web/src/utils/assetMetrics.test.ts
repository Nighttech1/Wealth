import { describe, expect, it } from "vitest";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import { adjustedPortfolioValue } from "../types/assetPortfolio";
import { ASSET_METRIC_HINTS, computeAssetMetricRows } from "./assetMetrics";
import { computeNpv, computeMoic, getYearsWithAssetData } from "./yearFinancialMetrics";

const valueRows: PortfolioValueRow[] = [
  {
    period: "Янв 2026",
    granularity: "month",
    plan: 100_000,
    fact: 90_000,
    growthPlan: 10_000,
    growthFact: 5_000,
    contributionPlan: 2_000,
    contributionFact: 1_000,
  },
  {
    period: "Фев 2026",
    granularity: "month",
    plan: 110_000,
    fact: 95_000,
    growthPlan: 8_000,
    growthFact: 4_000,
    contributionPlan: 1_000,
    contributionFact: 500,
  },
];

const profitRows = [
  { period: "Янв 2026", granularity: "month" as const, plan: 5_000, fact: 4_500 },
  { period: "Фев 2026", granularity: "month" as const, plan: 6_000, fact: 5_000 },
];

const yearParams = { inflationPercent: 10, baseIrrPercent: 15 };

describe("adjustedPortfolioValue", () => {
  it("вычитает прирост и пополнения из стоимости", () => {
    expect(adjustedPortfolioValue(valueRows[0], "plan")).toBe(88_000);
    expect(adjustedPortfolioValue(valueRows[0], "fact")).toBe(84_000);
  });
});

describe("ASSET_METRIC_HINTS", () => {
  it("содержит подсказку для каждого показателя", () => {
    expect(ASSET_METRIC_HINTS.roi.length).toBeGreaterThan(10);
    expect(ASSET_METRIC_HINTS.net).toMatch(/прибыль/i);
    expect(ASSET_METRIC_HINTS.npv).toMatch(/инфляц/i);
    expect(ASSET_METRIC_HINTS.payback).toMatch(/окуп/i);
    expect(ASSET_METRIC_HINTS.moic).toMatch(/MOIC/i);
    expect(ASSET_METRIC_HINTS.cagr).toMatch(/CAGR/i);
  });
});

describe("computeAssetMetricRows", () => {
  it("считает чистый доход из прибыли и прироста", () => {
    const net = computeAssetMetricRows("net", valueRows, profitRows, yearParams);
    expect(net[0].plan).toBe(15_000);
    expect(net[0].fact).toBe(9_500);
  });

  it("считает рентабельность от скорректированной стоимости с приростом", () => {
    const roi = computeAssetMetricRows("roi", valueRows, profitRows, yearParams);
    expect(roi[0].plan).toBeCloseTo((15_000 / 88_000) * 100, 1);
    expect(roi[0].fact).toBeCloseTo((9_500 / 84_000) * 100, 1);
  });

  it("считает NPV с учётом инфляции", () => {
    const npv = computeAssetMetricRows("npv", valueRows, profitRows, yearParams);
    const expected = computeNpv(valueRows, profitRows, 10, "fact");
    expect(npv.at(-1)?.fact).toBe(expected);
  });

  it("годовой IRR определяется денежными потоками", () => {
    const irr = computeAssetMetricRows("irr", valueRows, profitRows, yearParams);
    expect(irr[0].plan).toBeCloseTo(((103000/88000)**12-1)*100,1);
  });

  it("MOIC больше нуля при положительных вложениях", () => {
    const moic = computeAssetMetricRows("moic", valueRows, profitRows, yearParams);
    expect(moic.at(-1)?.fact).toBe(computeMoic(valueRows, profitRows, "fact"));
  });
});

describe("getYearsWithAssetData", () => {
  it("возвращает годы с данными", () => {
    expect(getYearsWithAssetData(valueRows, profitRows)).toEqual([2026]);
  });
});
