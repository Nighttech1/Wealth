import { describe, expect, it } from "vitest";
import { mockPortfolio } from "../data/mockAssets";
import { askDynamicsAi } from "./aiAssistant";

describe("askDynamicsAi demo mode", () => {
  it("заполняет май случайными значениями 1000–5000 для всех активов", async () => {
    const result = await askDynamicsAi({
      apiKey: "",
      apiBaseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      categories: mockPortfolio.categories,
      calendarMonths: ["2026-05"],
      snapshots: {},
      messages: [
        {
          role: "user",
          content: "заполни случайным образом все ячейки за май от 1000 до 5000",
        },
      ],
    });

    const may = result.update?.snapshots?.["2026-05"];
    expect(may).toBeDefined();
    const values = Object.values(may!);
    expect(values.length).toBeGreaterThan(0);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(1000);
      expect(v).toBeLessThanOrEqual(5000);
    }
  });
});
