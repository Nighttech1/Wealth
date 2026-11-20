import { describe, expect, it } from "vitest";
import { goalFromRows } from "./goalChart";

describe("goalFromRows", () => {
  it("сохраняет id при редактировании", () => {
    const g = goalFromRows("Тест", 1_000_000, undefined, [
      { period: "Янв 2025", granularity: "month", plan: 100_000, fact: 50_000 },
    ], "goal_existing");
    expect(g?.id).toBe("goal_existing");
  });

  it("создаёт цель при плане без факта", () => {
    const g = goalFromRows("Тест", 1_000_000, undefined, [
      { period: "2025", granularity: "year", plan: 100_000, fact: 0 },
    ]);
    expect(g).not.toBeNull();
    expect(g!.saved).toBe(0);
    expect(g!.history).toHaveLength(1);
  });

  it("сохраняет сумму факта", () => {
    const g = goalFromRows("Тест", 500_000, "описание", [
      { period: "2024", granularity: "year", plan: 50_000, fact: 40_000 },
      { period: "2025", granularity: "year", plan: 60_000, fact: 55_000 },
    ]);
    expect(g!.saved).toBe(95_000);
    expect(g!.description).toBe("описание");
  });
});
