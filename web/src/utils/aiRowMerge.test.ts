import { describe, expect, it } from "vitest";
import { mergeGoalHistoryRows, mergePortfolioValueRows } from "./aiRowMerge";

describe("aiRowMerge", () => {
  it("обновляет строку цели по сокращённому названию месяца", () => {
    const base = [
      { period: "Фев", granularity: "month" as const, plan: 85_000, fact: 85_000 },
      { period: "Мар", granularity: "month" as const, plan: 92_000, fact: 92_000 },
    ];
    const merged = mergeGoalHistoryRows(base, [
      { period: "Mar", granularity: "month", plan: 102_000, fact: 102_000 },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[1]!.plan).toBe(102_000);
    expect(merged[1]!.fact).toBe(102_000);
  });

  it("добавляет новый период если не найден", () => {
    const base = [
      { period: "Май 2026", granularity: "month" as const, plan: 10_000, fact: 8_000 },
    ];
    const merged = mergeGoalHistoryRows(base, [
      { period: "Июн 2026", granularity: "month", plan: 12_000, fact: 11_000 },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[1]!.period).toBe("Июн 2026");
  });

  it("мерджит valueRows актива без потери других полей", () => {
    const base = [
      {
        period: "Янв 2026",
        granularity: "month" as const,
        plan: 40_000,
        fact: 47_784,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 0,
        contributionFact: 0,
      },
      {
        period: "Фев 2026",
        granularity: "month" as const,
        plan: 50_000,
        fact: 50_000,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 0,
        contributionFact: 0,
      },
    ];
    const merged = mergePortfolioValueRows(base, [
      {
        period: "Feb 2026",
        granularity: "month",
        plan: 60_000,
        fact: 67_784,
        growthPlan: 0,
        growthFact: 0,
        contributionPlan: 0,
        contributionFact: 0,
      },
    ]);
    expect(merged[0]!.fact).toBe(47_784);
    expect(merged[1]!.fact).toBe(67_784);
  });
});
