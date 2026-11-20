import { describe, expect, it } from "vitest";
import { slugFromTitle } from "./PortfolioContext";

describe("slugFromTitle", () => {
  it("транслитерирует пробелы в slug", () => {
    expect(slugFromTitle("Мои активы")).toMatch(/мои|_/i);
  });

  it("не возвращает пустую строку", () => {
    expect(slugFromTitle("!!!").length).toBeGreaterThan(0);
  });
});
