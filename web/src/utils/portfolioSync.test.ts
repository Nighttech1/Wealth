import { describe, expect, it } from "vitest";
import { mockPortfolio } from "../data/mockAssets";
import {
  applyAssetValuePatch,
  applyWidgetValueToPortfolioRows,
  currentMonthPeriodLabel,
  snapshotPatchForAssetValues,
  syncPortfolioFromSnapshotPatch,
  valueRubFromPortfolioRows,
} from "./portfolioSync";

describe("portfolioSync", () => {
  it("обновляет valueRub активов в портфеле", () => {
    const next = applyAssetValuePatch(mockPortfolio, { cash: 99_000 });
    const cash = next.categories
      .flatMap((c) => c.items)
      .find((i) => i.id === "cash");
    expect(cash?.valueRub).toBe(99_000);
    expect(next.netWorthRub).toBeGreaterThan(mockPortfolio.netWorthRub);
  });

  it("синхронизирует виджеты из снимка текущего месяца", () => {
    const now = new Date("2026-06-08");
    const monthId = "2026-06";
    const next = syncPortfolioFromSnapshotPatch(
      mockPortfolio,
      { [monthId]: { cash: 77_777 }, "2025-05": { cash: 1 } },
      now,
    );
    const cash = next.categories
      .flatMap((c) => c.items)
      .find((i) => i.id === "cash");
    expect(cash?.valueRub).toBe(77_777);
  });

  it("берёт стоимость за текущий месяц из таблицы актива", () => {
    const now = new Date("2026-06-08");
    const label = currentMonthPeriodLabel(now);
    const value = valueRubFromPortfolioRows(
      [
        {
          period: label,
          granularity: "month",
          plan: 50_000,
          fact: 55_000,
          growthPlan: 0,
          growthFact: 0,
          contributionPlan: 0,
          contributionFact: 0,
        },
      ],
      now,
    );
    expect(value).toBe(55_000);
  });

  it("виджет → строки таблицы стоимости за текущий месяц", () => {
    const now = new Date("2026-06-08");
    const label = currentMonthPeriodLabel(now);
    const rows = applyWidgetValueToPortfolioRows(
      [
        {
          period: "Май 2026",
          granularity: "month",
          plan: 1,
          fact: 1,
          growthPlan: 0,
          growthFact: 0,
          contributionPlan: 0,
          contributionFact: 0,
        },
      ],
      88_888,
      now,
    );
    const june = rows.find((r) => r.period === label);
    expect(june?.fact).toBe(88_888);
    expect(june?.plan).toBe(88_888);
  });

  it("создаёт снимок динамики за текущий месяц", () => {
    const patch = snapshotPatchForAssetValues({ cash: 42_000 }, new Date("2026-06-08"));
    expect(patch["2026-06"]?.cash).toBe(42_000);
  });
});
