import { describe, expect, it } from "vitest";
import { nextPeriodLabel } from "./periodSequence";

describe("nextPeriodLabel", () => {
  it("следующий месяц после июня 2026", () => {
    expect(nextPeriodLabel("month", "Июн 2026")).toBe("Июл 2026");
  });

  it("следующий месяц после декабря", () => {
    expect(nextPeriodLabel("month", "Дек 2026")).toBe("Янв 2027");
  });

  it("следующий год", () => {
    expect(nextPeriodLabel("year", "2026")).toBe("2027");
  });
});
