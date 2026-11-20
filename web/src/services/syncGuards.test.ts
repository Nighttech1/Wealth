import { describe, expect, it } from "vitest";
import {
  findDestructiveKeyClears,
  hasMeaningfulSyncData,
  isNonemptySyncValue,
} from "./syncGuards";

describe("syncGuards", () => {
  it("пустые JSON не считаются данными", () => {
    expect(isNonemptySyncValue("[]")).toBe(false);
    expect(isNonemptySyncValue("{}")).toBe(false);
    expect(isNonemptySyncValue('[{"id":"a"}]')).toBe(true);
  });

  it("hasMeaningfulSyncData игнорирует метаданные", () => {
    expect(
      hasMeaningfulSyncData({
        "finance-demo-wipe-version": "1",
        "finance-user-data-initialized": "1",
      }),
    ).toBe(false);
    expect(
      hasMeaningfulSyncData({
        "finance-portfolio": '{"categories":[{"id":"c1","items":[]}]}',
      }),
    ).toBe(true);
  });

  it("findDestructiveKeyClears находит затирание раздела", () => {
    const existing = { "finance-portfolio": '[{"id":"a"}]' };
    expect(findDestructiveKeyClears(existing, {})).toEqual([]);
    expect(findDestructiveKeyClears(existing, { "finance-portfolio": "[]" })).toEqual([
      "finance-portfolio",
    ]);
    expect(
      findDestructiveKeyClears(existing, { "finance-portfolio": '[{"id":"b"}]' }),
    ).toEqual([]);
  });
});
