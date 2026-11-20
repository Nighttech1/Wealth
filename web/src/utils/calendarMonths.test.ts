import { describe, expect, it } from "vitest";
import { buildCalendarMonthColumnsForYear } from "./calendarMonths";

describe("buildCalendarMonthColumnsForYear", () => {
  it("возвращает только месяцы выбранного года", () => {
    const cols2026 = buildCalendarMonthColumnsForYear(2026);
    expect(cols2026.every((c) => c.year === 2026)).toBe(true);
    expect(cols2026.some((c) => c.id === "2026-06")).toBe(true);
    expect(cols2026.some((c) => c.id === "2025-12")).toBe(false);
  });

  it("для 2025 начинается с марта", () => {
    const cols2025 = buildCalendarMonthColumnsForYear(2025);
    expect(cols2025[0]?.month).toBe(2);
    expect(cols2025[cols2025.length - 1]?.id).toBe("2025-12");
  });

  it("показывает полный календарный год, включая будущие месяцы", () => {
    const cols2026 = buildCalendarMonthColumnsForYear(2026);
    expect(cols2026.length).toBe(12);
    expect(cols2026[0]?.id).toBe("2026-01");
    expect(cols2026[cols2026.length - 1]?.id).toBe("2026-12");
  });
});
