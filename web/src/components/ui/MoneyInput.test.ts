import { describe, expect, it } from "vitest";
import { applyPortfolioContributionEdit } from "../../utils/portfolioGranularity";
import type { PortfolioValueRow } from "../../types/assetPortfolio";

function row(period: string, contributionPlan: number): PortfolioValueRow {
  return {
    period,
    granularity: "month",
    plan: 10_000,
    fact: 0,
    growthPlan: 0,
    growthFact: 0,
    contributionPlan,
    contributionFact: 0,
  };
}

describe("Contribution input at coarse granularity", () => {
  it("промежуточное значение меньше факта закрытых месяцев не ломает сумму при commit", () => {
    const months = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн"].map((m, i) =>
      row(`${m} 2026`, 1_000 + i * 100),
    );
    const now = new Date("2026-05-15");
    const committed = applyPortfolioContributionEdit(months, "H1 2026", "half_year", 10_000, now);
    expect(committed[0]!.contributionPlan).toBe(1_000);
    expect(committed[4]!.contributionPlan).toBe(2_700);
    const partial = applyPortfolioContributionEdit(months, "H1 2026", "half_year", 1_000, now);
    expect(partial[0]!.contributionPlan).toBe(1_000);
    expect(partial[4]!.contributionPlan).toBe(0);
    expect(partial[5]!.contributionPlan).toBe(0);
  });
});
