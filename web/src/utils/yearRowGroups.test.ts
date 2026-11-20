import { describe, expect, it } from "vitest";
import { groupRowsByYear } from "./yearRowGroups";

describe("groupRowsByYear", () => {
  it("группирует строки по году в порядке появления", () => {
    const rows = [
      { period: "Июн 2026", v: 1 },
      { period: "Июл 2026", v: 2 },
      { period: "Янв 2027", v: 3 },
    ];
    const groups = groupRowsByYear(rows);
    expect(groups).toHaveLength(2);
    expect(groups[0]!.year).toBe(2026);
    expect(groups[0]!.items).toHaveLength(2);
    expect(groups[1]!.year).toBe(2027);
    expect(groups[1]!.items[0]!.index).toBe(2);
  });
});
