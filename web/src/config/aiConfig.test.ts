import { describe, expect, it } from "vitest";
import { resolveFinanceApiBase } from "./aiConfig";

describe("resolveFinanceApiBase", () => {
  it("uses explicit env when set", () => {
    expect(resolveFinanceApiBase("https://wealth.nighttech.ru", false)).toBe(
      "https://wealth.nighttech.ru",
    );
    expect(resolveFinanceApiBase("https://api.example.com/", true)).toBe(
      "https://api.example.com",
    );
  });

  it("uses empty base in production without env (same-origin /api)", () => {
    expect(resolveFinanceApiBase(undefined, true)).toBe("");
  });

  it("uses localhost in dev without env", () => {
    expect(resolveFinanceApiBase(undefined, false)).toBe("http://localhost:18080");
  });
});
