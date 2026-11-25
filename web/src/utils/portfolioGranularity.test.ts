import { describe, expect, it } from "vitest";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import { convertPortfolioValueRows, applyPortfolioContributionEdit, applyPortfolioPlanEdit, ensureMonthPeriodsExist, normalizePortfolioRowsFromStorage } from "./portfolioGranularity";

function row(
  period: string,
  granularity: PortfolioValueRow["granularity"],
  plan: number,
  contributionPlan = 0,
): PortfolioValueRow {
  return {
    period,
    granularity,
    plan,
    fact: 0,
    growthPlan: 0,
    growthFact: 0,
    contributionPlan,
    contributionFact: 0,
  };
}

describe("convertPortfolioValueRows", () => {
  const beforeSecondHalf = new Date(2026, 5, 15);
  it("Q3=130k и Q4=30k сохраняются при переключении полгода без правок", () => {
    const monthNames = [
      "Янв", "Фев", "Мар", "Апр", "Май", "Июн",
      "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек",
    ];
    let canonical = monthNames.map((m, i) => row(`${m} 2026`, "month", 1_000 + i * 100, 0));
    canonical = applyPortfolioContributionEdit(canonical, "Q3 2026", "quarter", 130_000, beforeSecondHalf);
    canonical = applyPortfolioContributionEdit(canonical, "Q4 2026", "quarter", 30_000, beforeSecondHalf);

    const quartersBefore = convertPortfolioValueRows(canonical, "month", "quarter");
    expect(quartersBefore.find((r) => r.period === "Q3 2026")!.contributionPlan).toBe(130_000);
    expect(quartersBefore.find((r) => r.period === "Q4 2026")!.contributionPlan).toBe(30_000);

    const half = convertPortfolioValueRows(canonical, "month", "half_year");
    expect(half.find((r) => r.period === "H2 2026")!.contributionPlan).toBe(160_000);

    const quartersAfter = convertPortfolioValueRows(canonical, "month", "quarter");
    expect(quartersAfter.find((r) => r.period === "Q3 2026")!.contributionPlan).toBe(130_000);
    expect(quartersAfter.find((r) => r.period === "Q4 2026")!.contributionPlan).toBe(30_000);
  });

  it("ручное изменение полугодия перераспределяет месяцы поровну", () => {
    const monthNames = [
      "Янв", "Фев", "Мар", "Апр", "Май", "Июн",
      "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек",
    ];
    let canonical = monthNames.map((m, i) => row(`${m} 2026`, "month", 1_000 + i * 100, 0));
    canonical = applyPortfolioContributionEdit(canonical, "Q3 2026", "quarter", 130_000, beforeSecondHalf);
    canonical = applyPortfolioContributionEdit(canonical, "Q4 2026", "quarter", 30_000, beforeSecondHalf);

    canonical = applyPortfolioContributionEdit(canonical, "H2 2026", "half_year", 160_000, beforeSecondHalf);
    const quarters = convertPortfolioValueRows(canonical, "month", "quarter");
    const q3 = quarters.find((r) => r.period === "Q3 2026")!.contributionPlan;
    const q4 = quarters.find((r) => r.period === "Q4 2026")!.contributionPlan;
    expect(q3 + q4).toBe(160_000);
    expect(Math.abs(q3 - q4)).toBeLessThanOrEqual(0.02);
  });

  it("кварталы по календарю: Q1=янв–мар, Q2=апр–июн", () => {
    const months = [
      row("Янв 2026", "month", 100, 10),
      row("Фев 2026", "month", 110, 10),
      row("Мар 2026", "month", 120, 10),
      row("Апр 2026", "month", 130, 10),
      row("Май 2026", "month", 140, 10),
      row("Июн 2026", "month", 150, 10),
    ];
    const quarters = convertPortfolioValueRows(months, "month", "quarter");
    expect(quarters.map((r) => r.period)).toEqual(["Q1 2026", "Q2 2026"]);
    expect(quarters[0]!.contributionPlan).toBe(30);
    expect(quarters[0]!.plan).toBe(120);
    expect(quarters[1]!.plan).toBe(150);
  });

  it("пополнение за полгода: закрытые месяцы не меняются, остаток на открытые", () => {
    const months = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн"].map((m, i) =>
      row(`${m} 2026`, "month", 10_000 + i * 1_000, 1_000 + i * 100),
    );
    const now = new Date("2026-05-15");
    const updated = applyPortfolioContributionEdit(months, "H1 2026", "half_year", 10_000, now);
    expect(updated[0]!.contributionPlan).toBe(1_000);
    expect(updated[3]!.contributionPlan).toBe(1_300);
    expect(updated[4]!.contributionPlan).toBe(2_700);
    expect(updated[5]!.contributionPlan).toBe(2_700);
  });

  it("месяц → квартал → месяц сохраняет исходные значения", () => {
    const months = [
      row("Янв 2026", "month", 18_900, 924),
      row("Фев 2026", "month", 19_320, 950),
      row("Мар 2026", "month", 19_740, 977),
      row("Апр 2026", "month", 20_160, 1_003),
      row("Май 2026", "month", 20_580, 1_029),
      row("Июн 2026", "month", 21_000, 1_055),
    ];
    const quarters = convertPortfolioValueRows(months, "month", "quarter");
    expect(quarters[0]!.contributionPlan).toBe(924 + 950 + 977);
    expect(quarters[0]!.plan).toBe(19_740);
    expect(quarters[1]!.contributionPlan).toBe(1_003 + 1_029 + 1_055);

    let canonical = months;
    for (let i = 0; i < 5; i++) {
      const q = convertPortfolioValueRows(canonical, "month", "quarter");
      expect(q[0]!.contributionPlan).toBe(924 + 950 + 977);
      expect(q[0]!.plan).toBe(19_740);
      const back = convertPortfolioValueRows(canonical, "month", "month");
      expect(back[0]!.contributionPlan).toBe(924);
      expect(back[0]!.plan).toBe(18_900);
      expect(back[2]!.plan).toBe(19_740);
      canonical = back;
    }
    expect(canonical[5]!.contributionPlan).toBe(1_055);
  });

  it("1 полгода → 2 квартала и 6 месяцев", () => {
    const half = [row("H1 2026", "half_year", 600, 60)];
    const quarters = convertPortfolioValueRows(half, "half_year", "quarter");
    const months = convertPortfolioValueRows(half, "half_year", "month");
    expect(quarters).toHaveLength(2);
    expect(quarters[0]!.plan).toBe(30);
    expect(quarters[1]!.plan).toBe(600);
    expect(quarters[0]!.contributionPlan).toBe(30);
    expect(months).toHaveLength(6);
    expect(months[5]!.plan).toBe(600);
    expect(months.every((m) => m.contributionPlan === 10)).toBe(true);
  });

  it("1 год → 2 полугодия, 4 квартала, 12 месяцев", () => {
    const years = [row("2026", "year", 1200, 120)];
    const halves = convertPortfolioValueRows(years, "year", "half_year");
    const quarters = convertPortfolioValueRows(years, "year", "quarter");
    const months = convertPortfolioValueRows(years, "year", "month");
    expect(halves).toHaveLength(2);
    expect(quarters).toHaveLength(4);
    expect(months).toHaveLength(12);
    expect(months[0]!.contributionPlan).toBe(10);
    expect(months[11]!.plan).toBe(1200);
    expect(quarters[3]!.plan).toBe(1200);
    expect(halves[1]!.plan).toBe(1200);
    expect(halves[0]!.plan).toBe(60);
  });

  it("месяц → квартал: стоимость и прирост = последний месяц календарного квартала", () => {
    const months = [
      row("Июн 2026", "month", 50_500, 50_000),
      row("Июл 2026", "month", 61_105, 10_000),
      row("Авг 2026", "month", 71_816, 10_000),
      row("Сен 2026", "month", 82_632, 10_000),
    ];
    const quarters = convertPortfolioValueRows(months, "month", "quarter");
    expect(quarters).toHaveLength(2);
    expect(quarters[0]!.period).toBe("Q2 2026");
    expect(quarters[0]!.plan).toBe(50_500);
    expect(quarters[0]!.contributionPlan).toBe(50_000);
    expect(quarters[1]!.period).toBe("Q3 2026");
    expect(quarters[1]!.plan).toBe(82_632);
    expect(quarters[1]!.contributionPlan).toBe(30_000);
  });

  it("добавленная строка на полгода даёт +6 месяцев при переходе на месяц", () => {
    const twoHalves = [
      row("H1 2026", "half_year", 600, 0),
      row("H2 2026", "half_year", 600, 0),
    ];
    const months = convertPortfolioValueRows(twoHalves, "half_year", "month");
    expect(months).toHaveLength(12);
  });

  it("план на год при 6 месяцах создаёт 12 строк, декабрь = годовая стоимость", () => {
    const partial = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн"].map((m) =>
      row(`${m} 2026`, "month", 100, 0),
    );
    const canonical = applyPortfolioPlanEdit(partial, "2026", "year", 500_000);
    expect(canonical).toHaveLength(12);
    expect(canonical.find((r) => r.period === "Дек 2026")!.plan).toBe(500_000);
    const months = convertPortfolioValueRows(canonical, "month", "month");
    expect(months).toHaveLength(12);
    expect(months.find((r) => r.period === "Дек 2026")!.plan).toBe(500_000);
  });

  it("H2 2026 можно добавить после H1 (только янв–июн)", () => {
    const partial = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн"].map((m) =>
      row(`${m} 2026`, "month", 100, 0),
    );
    const h2Months = ["Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"].map((m) => `${m} 2026`);
    const expanded = ensureMonthPeriodsExist(partial, h2Months);
    expect(expanded).toHaveLength(12);
    const halves = convertPortfolioValueRows(expanded, "month", "half_year");
    expect(halves.map((r) => r.period)).toEqual(["H1 2026", "H2 2026"]);
  });
});

describe("normalizePortfolioRowsFromStorage", () => {
  it("кварталы будущих лет: месяц показывает месяцы, квартал — те же годы", () => {
    const corrupted = [
      row("Q1 2027", "month", 100_000, 10_000),
      row("Q2 2027", "month", 110_000, 10_000),
      row("Q3 2027", "month", 120_000, 10_000),
      row("Q4 2027", "month", 130_000, 10_000),
      row("Q1 2028", "month", 140_000, 10_000),
    ];

    const monthView = normalizePortfolioRowsFromStorage(corrupted, "month");
    expect(monthView.displayRows.every((r) => !/^Q[1-4]/.test(r.period))).toBe(true);
    expect(monthView.displayRows.some((r) => r.period === "Янв 2027")).toBe(true);
    expect(monthView.displayRows.some((r) => r.period === "Дек 2027")).toBe(true);
    expect(monthView.displayRows.some((r) => r.period === "Янв 2028")).toBe(true);

    const quarterView = normalizePortfolioRowsFromStorage(corrupted, "quarter");
    expect(quarterView.displayRows.map((r) => r.period)).toEqual([
      "Q1 2027",
      "Q2 2027",
      "Q3 2027",
      "Q4 2027",
      "Q1 2028",
    ]);
  });

  it("сохранённые квартальные строки с granularity=quarter восстанавливаются", () => {
    const stored = [
      row("Q1 2026", "quarter", 50_000, 5_000),
      row("Q2 2026", "quarter", 60_000, 5_000),
    ];
    const restored = normalizePortfolioRowsFromStorage(stored, "quarter");
    expect(restored.displayGranularity).toBe("quarter");
    expect(restored.displayRows).toHaveLength(2);
    expect(restored.canonicalMonthlyRows).toHaveLength(6);
    expect(restored.canonicalMonthlyRows.find((r) => r.period === "Июн 2026")!.plan).toBe(60_000);
  });
});
