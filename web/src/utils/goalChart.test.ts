import { describe, expect, it } from "vitest";
import { mockFinancialGoals } from "../data/mockFinancialGoals";
import { buildGoalChartData, estimateGoalTargetDate, previewGoalFromRows } from "./goalChart";

const emergencyFund = mockFinancialGoals[0];

describe("buildGoalChartData", () => {
  it("включает фактические точки из истории", () => {
    const data = buildGoalChartData(emergencyFund, "6m");
    const actual = data.filter((p) => !p.isFuture);
    expect(actual.length).toBe(6);
    expect(actual.every((p) => p.cumulativeActual !== null)).toBe(true);
  });

  it("добавляет планируемые поступления до цели", () => {
    const data = buildGoalChartData(emergencyFund, "6m");
    const future = data.filter((p) => p.isFuture);
    expect(future.length).toBeGreaterThan(0);
    expect(future.every((p) => p.cumulativeActual === null)).toBe(true);
    expect(future.every((p) => p.cumulativePlanned !== null)).toBe(true);
    const lastPlanned = future[future.length - 1].cumulativePlanned!;
    expect(lastPlanned).toBeLessThanOrEqual(emergencyFund.target);
  });

  it("накопительный план и факт на последней фактической точке заданы", () => {
    const data = buildGoalChartData(emergencyFund, "3m");
    const lastActual = data.filter((p) => !p.isFuture).at(-1)!;
    expect(lastActual.cumulativePlanned).toBeGreaterThan(0);
    expect(lastActual.cumulativeActual).toBeGreaterThan(0);
  });

  it("предпросмотр включает все строки таблицы по порядку", () => {
    const goal = previewGoalFromRows("Цель", 1_000_000, undefined, [
      { period: "Янв 2025", granularity: "month", plan: 0, fact: 0 },
      { period: "Фев 2025", granularity: "month", plan: 0, fact: 0 },
      { period: "Мар 2025", granularity: "month", plan: 10_000, fact: 5_000 },
    ]);
    expect(goal).not.toBeNull();
    const actual = buildGoalChartData(goal!, "all").filter((p) => !p.isFuture);
    expect(actual).toHaveLength(3);
    expect(actual[0].month).toBe("Янв 2025");
    expect(actual[1].month).toBe("Фев 2025");
  });

  it("режет историю по временному масштабу", () => {
    const three = buildGoalChartData(emergencyFund, "3m").filter((p) => !p.isFuture);
    const all = buildGoalChartData(emergencyFund, "all").filter((p) => !p.isFuture);
    expect(three.length).toBe(3);
    expect(all.length).toBe(emergencyFund.history.length);
  });

  it("разворачивает кварталы в помесячные точки на графике", () => {
    const goal = previewGoalFromRows("Q", 1_000_000, undefined, [
      { period: "Q1 2026", granularity: "quarter", plan: 90, fact: 30 },
    ]);
    const actual = buildGoalChartData(goal!, "all").filter((p) => !p.isFuture);
    expect(actual).toHaveLength(3);
    expect(actual.at(-1)?.cumulativeActual).toBe(30);
  });

  it("подписи будущих периодов — месяцы, не +1", () => {
    const goal = previewGoalFromRows("Тест", 10_000, undefined, [
      { period: "Янв 2025", granularity: "month", plan: 100, fact: 0 },
    ]);
    const data = buildGoalChartData(goal!, "all");
    const future = data.filter((p) => p.isFuture);
    expect(future.length).toBeGreaterThan(0);
    expect(future[0].month).not.toMatch(/^\+/);
  });
});

describe("estimateGoalTargetDate", () => {
  it("возвращает дату в формате «месяц год г.»", () => {
    const date = estimateGoalTargetDate(mockFinancialGoals[0], new Date("2026-05-31"));
    expect(date).toMatch(/2028/);
    expect(date).toBeTruthy();
  });

  it("null если цель уже достигнута", () => {
    const goal = {
      ...mockFinancialGoals[0],
      saved: mockFinancialGoals[0].target,
      history: mockFinancialGoals[0].history.map((r) => ({
        ...r,
        fact: r.plan,
      })),
    };
    expect(estimateGoalTargetDate(goal)).toBeNull();
  });
});
