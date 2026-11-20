import { describe, expect, it } from "vitest";
import { convertGoalRows } from "./goalGranularity";
import type { GoalHistoryRow } from "../data/mockFinancialGoals";

function row(
  period: string,
  granularity: GoalHistoryRow["granularity"],
  plan: number,
  fact: number,
): GoalHistoryRow {
  return { period, granularity, plan, fact };
}

describe("convertGoalRows", () => {
  it("суммирует 3 месяца в один квартал", () => {
    const months = [
      row("Янв 2026", "month", 10, 5),
      row("Фев 2026", "month", 20, 10),
      row("Мар 2026", "month", 30, 15),
    ];
    const q = convertGoalRows(months, "month", "quarter");
    expect(q).toHaveLength(1);
    expect(q[0].plan).toBe(60);
    expect(q[0].fact).toBe(30);
  });

  it("делит квартал на 3 месяца поровну", () => {
    const quarters = [row("Q2 2026", "quarter", 90, 60)];
    const months = convertGoalRows(quarters, "quarter", "month");
    expect(months).toHaveLength(3);
    expect(months.every((m) => m.plan === 30)).toBe(true);
    expect(months.every((m) => m.fact === 20)).toBe(true);
  });

  it("суммирует 4 квартала в год", () => {
    const quarters = [
      row("Q1", "quarter", 100, 10),
      row("Q2", "quarter", 200, 20),
      row("Q3", "quarter", 300, 30),
      row("Q4", "quarter", 400, 40),
    ];
    const years = convertGoalRows(quarters, "quarter", "year");
    expect(years).toHaveLength(1);
    expect(years[0].plan).toBe(1000);
    expect(years[0].fact).toBe(100);
  });

  it("делит год на 12 месяцев", () => {
    const years = [row("2026", "year", 1200, 600)];
    const months = convertGoalRows(years, "year", "month");
    expect(months).toHaveLength(12);
    expect(months[0].plan).toBe(100);
    expect(months[0].fact).toBe(50);
  });
});
