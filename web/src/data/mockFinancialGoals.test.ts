import { describe, expect, it } from "vitest";
import { defaultPeriodLabel } from "./mockFinancialGoals";

describe("defaultPeriodLabel", () => {
  const y = new Date().getFullYear();

  it("месяцы идут подряд без повтора в пределах года", () => {
    expect(defaultPeriodLabel("month", 0)).toBe(`Янв ${y}`);
    expect(defaultPeriodLabel("month", 1)).toBe(`Фев ${y}`);
    expect(defaultPeriodLabel("month", 12)).toBe(`Янв ${y + 1}`);
  });

  it("кварталы: Q1–Q4, затем снова Q1 следующего года", () => {
    expect(defaultPeriodLabel("quarter", 0)).toBe(`Q1 ${y}`);
    expect(defaultPeriodLabel("quarter", 3)).toBe(`Q4 ${y}`);
    expect(defaultPeriodLabel("quarter", 4)).toBe(`Q1 ${y + 1}`);
    expect(defaultPeriodLabel("quarter", 5)).toBe(`Q2 ${y + 1}`);
  });

  it("полгода: H1, H2, затем H1 следующего года", () => {
    expect(defaultPeriodLabel("half_year", 0)).toBe(`H1 ${y}`);
    expect(defaultPeriodLabel("half_year", 1)).toBe(`H2 ${y}`);
    expect(defaultPeriodLabel("half_year", 2)).toBe(`H1 ${y + 1}`);
  });

  it("годы идут последовательно", () => {
    expect(defaultPeriodLabel("year", 0)).toBe(String(y));
    expect(defaultPeriodLabel("year", 1)).toBe(String(y + 1));
  });
});
