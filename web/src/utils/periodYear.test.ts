import { describe, expect, it } from "vitest";
import { filterRowsByYear, parseYearFromPeriod } from "./periodYear";

describe("parseYearFromPeriod", () => {
  it("извлекает год из подписи периода", () => {
    expect(parseYearFromPeriod("Июн 2026")).toBe(2026);
    expect(parseYearFromPeriod("Q1 2025")).toBe(2025);
    expect(parseYearFromPeriod("2024")).toBe(2024);
    expect(parseYearFromPeriod("Фев")).toBeNull();
  });
});

describe("filterRowsByYear", () => {
  it("оставляет строки выбранного года", () => {
    const rows = [
      { period: "Янв 2025", plan: 1, fact: 1 },
      { period: "Янв 2026", plan: 2, fact: 2 },
    ];
    expect(filterRowsByYear(rows, 2026)).toHaveLength(1);
    expect(filterRowsByYear(rows, 2026)[0]!.plan).toBe(2);
  });
});
