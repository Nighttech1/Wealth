import { describe, expect, it } from "vitest";
import {
  applyAutomaticFacts,
  enrichPortfolioValueRows,
  isPeriodClosedForFact,
  isPortfolioRowInputLocked,
} from "./planFactAutomation";
import type { PortfolioValueRow } from "../types/assetPortfolio";

describe("planFactAutomation", () => {
  it("июнь закрывается для факта с 1 июля", () => {
    const june = "Июн 2026";
    expect(isPeriodClosedForFact(june, "month", new Date("2026-06-30"))).toBe(false);
    expect(isPeriodClosedForFact(june, "month", new Date("2026-07-01"))).toBe(true);
  });

  it("факт = план для завершённых месяцев", () => {
    const rows = applyAutomaticFacts(
      [{ period: "Май 2026", granularity: "month", plan: 100_000, fact: 0 }],
      new Date("2026-06-15"),
    );
    expect(rows[0]!.fact).toBe(100_000);
  });

  it("факт = 0 для текущего незавершённого месяца", () => {
    const rows = applyAutomaticFacts(
      [{ period: "Июн 2026", granularity: "month", plan: 120_000, fact: 99_000 }],
      new Date("2026-06-15"),
    );
    expect(rows[0]!.fact).toBe(0);
  });

  it("считает прирост из плана и пополнений", () => {
    const enriched = enrichPortfolioValueRows(
      [
        {
          period: "Май 2026",
          granularity: "month",
          plan: 100_000,
          fact: 0,
          growthPlan: 0,
          growthFact: 0,
          contributionPlan: 10_000,
          contributionFact: 0,
        },
        {
          period: "Июн 2026",
          granularity: "month",
          plan: 130_000,
          fact: 0,
          growthPlan: 0,
          growthFact: 0,
          contributionPlan: 15_000,
          contributionFact: 0,
        },
      ],
      new Date("2026-06-15"),
    );
    expect(enriched[0]!.growthPlan).toBe(90_000);
    expect(enriched[1]!.growthPlan).toBe(105_000);
    expect(enriched[1]!.fact).toBe(0);
  });

  it("блокирует ввод для завершённого месяца на любом масштабе", () => {
    const canonical: PortfolioValueRow[] = [
      {
        period: "Янв 2026",
        granularity: "month",
        plan: 10_000,
        fact: 0,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 1_000,
        contributionFact: 0,
      },
      {
        period: "Фев 2026",
        granularity: "month",
        plan: 11_000,
        fact: 0,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 1_000,
        contributionFact: 0,
      },
      {
        period: "Мар 2026",
        granularity: "month",
        plan: 12_000,
        fact: 0,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 1_000,
        contributionFact: 0,
      },
      {
        period: "Апр 2026",
        granularity: "month",
        plan: 13_000,
        fact: 0,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 1_000,
        contributionFact: 0,
      },
    ];
    const now = new Date("2026-04-15");
    expect(isPortfolioRowInputLocked("Мар 2026", "month", canonical, now)).toBe(true);
    expect(isPortfolioRowInputLocked("Апр 2026", "month", canonical, now)).toBe(false);
    expect(isPortfolioRowInputLocked("Q1 2026", "quarter", canonical, now)).toBe(true);
    expect(isPortfolioRowInputLocked("Q2 2026", "quarter", canonical, now)).toBe(false);
  });
});
