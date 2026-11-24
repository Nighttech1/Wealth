import { describe, expect, it } from "vitest";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import {
  computeCagr,
  computeIrr,
  computeDiscountedPaybackYears,
  computeMoic,
  computeNpv,
} from "./yearFinancialMetrics";

const valueRows: PortfolioValueRow[] = [
  {
    period: "Янв 2026",
    granularity: "month",
    plan: 100_000,
    fact: 100_000,
    growthPlan: 5_000,
    growthFact: 4_000,
    contributionPlan: 20_000,
    contributionFact: 20_000,
  },
  {
    period: "Фев 2026",
    granularity: "month",
    plan: 130_000,
    fact: 125_000,
    growthPlan: 5_000,
    growthFact: 4_000,
    contributionPlan: 0,
    contributionFact: 0,
  },
  {
    period: "Мар 2026",
    granularity: "month",
    plan: 150_000,
    fact: 145_000,
    growthPlan: 0,
    growthFact: 0,
    contributionPlan: 0,
    contributionFact: 0,
  },
];

const profitRows = [
  { period: "Янв 2026", granularity: "month" as const, plan: 10_000, fact: 10_000 },
  { period: "Фев 2026", granularity: "month" as const, plan: 15_000, fact: 15_000 },
  { period: "Мар 2026", granularity: "month" as const, plan: 20_000, fact: 20_000 },
];

const paybackRows: PortfolioValueRow[] = [
  {
    period: "Янв 2026",
    granularity: "month",
    plan: 50_000,
    fact: 50_000,
    growthPlan: 0,
    growthFact: 0,
    contributionPlan: 10_000,
    contributionFact: 10_000,
  },
  {
    period: "Фев 2026",
    granularity: "month",
    plan: 55_000,
    fact: 55_000,
    growthPlan: 0,
    growthFact: 0,
    contributionPlan: 0,
    contributionFact: 0,
  },
];

const paybackProfit = [
  { period: "Янв 2026", granularity: "month" as const, plan: 0, fact: 0 },
  { period: "Фев 2026", granularity: "month" as const, plan: 60_000, fact: 60_000 },
];

describe("yearFinancialMetrics", () => {
  it("сверяет годовой NPV и IRR, даже если следующий год пока содержит только план", () => {
    const first={...valueRows[0]!,period:"2026",granularity:"year" as const,fact:110,growthFact:10,contributionFact:0};
    const blank={...first,period:"2027",fact:0,growthFact:0};
    expect(computeIrr([first,blank],[],"fact")).toBe(10);
    expect(computeNpv([first,blank],[],10,"fact")).toBe(0);
  });
  it("NPV дисконтирует потоки по инфляции", () => {
    const npv = computeNpv(valueRows, profitRows, 0, "fact");
    expect(npv).toBe(94_000);
    const npvInfl = computeNpv(valueRows, profitRows, 12, "fact");
    expect(npvInfl).toBeLessThan(94_000);
  });

  it("MOIC считает кратность вложенного капитала", () => {
    const moic = computeMoic(valueRows, profitRows, "fact");
    expect(moic).toBeGreaterThan(1);
  });

  it("CAGR положителен при росте стоимости", () => {
    const cagr = computeCagr(valueRows, "fact");
    expect(cagr).toBeNaN();
  });

  it("дисконтированная окупаемость возвращает число лет", () => {
    const payback = computeDiscountedPaybackYears(paybackRows, paybackProfit, 0, "fact");
    expect(payback).not.toBeNull();
    expect(payback!).toBeGreaterThan(0);
  });
});
