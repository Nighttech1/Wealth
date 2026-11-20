import { describe, expect, it } from "vitest";
import { formatDaysUntilLabel } from "./UpcomingTransactions";

describe("UpcomingTransactions", () => {
  it("formatDaysUntilLabel склоняет дни", () => {
    expect(formatDaysUntilLabel(0)).toBe("сегодня");
    expect(formatDaysUntilLabel(1)).toBe("через 1 день");
    expect(formatDaysUntilLabel(3)).toBe("через 3 дня");
    expect(formatDaysUntilLabel(10)).toBe("через 10 дней");
  });
});
