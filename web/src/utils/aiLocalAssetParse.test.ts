import { describe, expect, it } from "vitest";
import type { GoalHistoryRow } from "../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import { parseMonthRangeFromText, tryLocalAssetParse } from "./aiLocalAssetParse";

const profitRows: GoalHistoryRow[] = [
  { period: "янв 2026", granularity: "month", plan: 0, fact: 0 },
  { period: "фев 2026", granularity: "month", plan: 0, fact: 0 },
  { period: "мар 2026", granularity: "month", plan: 0, fact: 0 },
  { period: "апр 2026", granularity: "month", plan: 0, fact: 0 },
  { period: "май 2026", granularity: "month", plan: 0, fact: 0 },
  { period: "июн 2026", granularity: "month", plan: 0, fact: 0 },
  { period: "июл 2026", granularity: "month", plan: 0, fact: 0 },
];

const valueRows: PortfolioValueRow[] = [];

describe("parseMonthRangeFromText", () => {
  it("parses january-june 2026", () => {
    expect(parseMonthRangeFromText("январь-июнь 2026")).toEqual({
      from: 0,
      to: 5,
      year: 2026,
    });
  });
});

describe("tryLocalAssetParse", () => {
  it("fills profit plan for jan-jun 2026 with 2000", () => {
    const text = "замени значения в план прибыли январь-июнь 2026 года - поставь там по 2000 руб";
    const result = tryLocalAssetParse(text, valueRows, profitRows);
    expect(result?.update?.profitRows).toBeDefined();
    for (let i = 0; i <= 5; i++) {
      expect(result!.update!.profitRows![i]!.plan).toBe(2000);
    }
    expect(result!.update!.profitRows![6]!.plan).toBe(0);
    expect(result!.reply).toMatch(/2[\s\u00a0]?000/);
  });
});
