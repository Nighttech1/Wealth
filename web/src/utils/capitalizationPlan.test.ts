import { describe, expect, it } from "vitest";
import {
  applyCapitalizationContributionChange,
  applyCapitalizationToRows,
  applyCapitalizationWithCanonical,
  computeCapitalizationSchedule,
  createCapitalizationBinding,
  isPlanLockedByCapitalization,
  removeRowsFromCapitalizationBinding,
  recomputeCapitalizationPlans,
  type CapitalizationInput,
} from "./capitalizationPlan";
import { convertPortfolioValueRows } from "./portfolioGranularity";

const baseInput: CapitalizationInput = {
  initialDeposit: 100_000,
  monthlyDeposit: 10_000,
  annualPercent: 12,
  termMonths: 3,
  reinvestGrowth: true,
};

describe("capitalizationPlan", () => {
  it("строит 3 месяца с реинвестированием", () => {
    const schedule = computeCapitalizationSchedule(
      baseInput,
      new Date("2026-06-15"),
    );
    expect(schedule).toHaveLength(3);
    expect(schedule[0]!.period).toBe("Июн 2026");
    expect(schedule[0]!.contributionPlan).toBe(110_000);
    expect(schedule[0]!.plan).toBeGreaterThan(110_000);
    expect(schedule[2]!.plan).toBeGreaterThan(schedule[1]!.plan);
  });

  it("без реинвеста прирост не накапливается в базе", () => {
    const schedule = computeCapitalizationSchedule(
      { ...baseInput, reinvestGrowth: false, termMonths: 2 },
      new Date("2026-01-10"),
    );
    expect(schedule[0]!.plan).toBeGreaterThan(schedule[0]!.contributionPlan);
    const month2Base = schedule[0]!.contributionPlan + baseInput.monthlyDeposit;
    expect(schedule[1]!.plan).toBeLessThan(month2Base * 1.02);
  });

  it("добавляет недостающие строки в таблицу", () => {
    const rows = applyCapitalizationToRows(
      [
        {
          period: "Июн 2026",
          granularity: "month",
          plan: 0,
          fact: 0,
          growthPlan: 0,
          growthFact: 0,
          contributionPlan: 0,
          contributionFact: 0,
        },
      ],
      "month",
      { ...baseInput, termMonths: 4 },
      new Date("2026-06-01"),
    );
    expect(rows.length).toBeGreaterThanOrEqual(4);
    expect(rows[0]!.contributionPlan).toBe(110_000);
    expect(rows[0]!.plan).toBeGreaterThan(0);
    expect(rows[3]!.period).toBe("Сен 2026");
  });

  it("пересчитывает план при изменении пополнения в заблокированных строках", () => {
    const input: CapitalizationInput = {
      initialDeposit: 100_000,
      monthlyDeposit: 10_000,
      annualPercent: 12,
      termMonths: 2,
      reinvestGrowth: true,
    };
    const now = new Date("2026-06-01");
    const base = applyCapitalizationToRows([], "month", input, now);
    const binding = createCapitalizationBinding(input, base, now);
    const changed = [...base];
    changed[1] = { ...changed[1]!, contributionPlan: 20_000 };
    const next = recomputeCapitalizationPlans(changed, binding);
    expect(next[1]!.plan).toBeGreaterThan(base[1]!.plan);
    expect(next[1]!.contributionPlan).toBe(20_000);
  });

  it("пополнение за квартал делится на 3 месяца в канонических строках", () => {
    const input: CapitalizationInput = {
      initialDeposit: 0,
      monthlyDeposit: 1_000,
      annualPercent: 12,
      termMonths: 6,
      reinvestGrowth: true,
    };
    const scheduleStart = new Date("2026-04-01");
    const base = applyCapitalizationToRows([], "month", input, scheduleStart);
    const binding = createCapitalizationBinding(input, base, scheduleStart);
    const updated = applyCapitalizationContributionChange(
      binding.canonicalMonthlyRows,
      binding,
      "Q2 2026",
      "quarter",
      9_000,
      scheduleStart,
    );
    expect(updated[0]!.contributionPlan).toBe(3_000);
    expect(updated[1]!.contributionPlan).toBe(3_000);
    expect(updated[2]!.contributionPlan).toBe(3_000);
    const bindingAfter = { ...binding, canonicalMonthlyRows: updated };
    expect(isPlanLockedByCapitalization("Q2 2026", "quarter", bindingAfter)).toBe(true);
  });

  it("удаление квартала убирает месяцы из канона и не восстанавливает строку", () => {
    const input: CapitalizationInput = {
      initialDeposit: 0,
      monthlyDeposit: 1_000,
      annualPercent: 12,
      termMonths: 6,
      reinvestGrowth: true,
    };
    const scheduleStart = new Date("2026-04-01");
    const base = applyCapitalizationToRows([], "month", input, scheduleStart);
    const binding = createCapitalizationBinding(input, base, scheduleStart);
    const quarterRows = convertPortfolioValueRows(base, "month", "quarter");
    const { binding: afterBinding, displayRows } = removeRowsFromCapitalizationBinding(
      binding,
      "Q2 2026",
      "quarter",
    );
    expect(displayRows.length).toBe(quarterRows.length - 1);
    expect(afterBinding!.canonicalMonthlyRows.length).toBe(base.length - 3);
    const again = convertPortfolioValueRows(afterBinding!.canonicalMonthlyRows, "month", "quarter");
    expect(again.some((r) => r.period === "Q2 2026")).toBe(false);
  });

  it("пополнение за полгода с закрытыми месяцами делит остаток на открытые", () => {
    const input: CapitalizationInput = {
      initialDeposit: 0,
      monthlyDeposit: 1_000,
      annualPercent: 12,
      termMonths: 6,
      reinvestGrowth: true,
    };
    const now = new Date("2026-05-15");
    const base = applyCapitalizationToRows([], "month", input, new Date("2026-01-10"));
    const binding = createCapitalizationBinding(input, base, new Date("2026-01-10"));
    const plansBefore = binding.canonicalMonthlyRows.map((r) => r.plan);
    const updated = applyCapitalizationContributionChange(
      binding.canonicalMonthlyRows,
      binding,
      "H1 2026",
      "half_year",
      10_000,
      now,
    );
    expect(updated[0]!.contributionPlan).toBe(base[0]!.contributionPlan);
    expect(updated[3]!.contributionPlan).toBe(base[3]!.contributionPlan);
    expect(updated[4]!.contributionPlan).toBe(3_000);
    expect(updated[5]!.contributionPlan).toBe(3_000);
    expect(updated.some((r, i) => r.plan !== plansBefore[i])).toBe(true);
  });

  it("пополнение за полгода делится на 6 месяцев и пересчитывает план", () => {
    const input: CapitalizationInput = {
      initialDeposit: 0,
      monthlyDeposit: 1_000,
      annualPercent: 12,
      termMonths: 12,
      reinvestGrowth: true,
    };
    const scheduleStart = new Date("2026-01-10");
    const base = applyCapitalizationToRows([], "month", input, scheduleStart);
    const binding = createCapitalizationBinding(input, base, scheduleStart);
    const plansBefore = binding.canonicalMonthlyRows.map((r) => r.plan);
    const updated = applyCapitalizationContributionChange(
      binding.canonicalMonthlyRows,
      binding,
      "H2 2026",
      "half_year",
      60_000,
      scheduleStart,
    );
    expect(updated.slice(6, 12).every((r) => r.contributionPlan === 10_000)).toBe(true);
    expect(updated.slice(6, 12).reduce((s, r) => s + r.contributionPlan, 0)).toBe(60_000);
    expect(updated.some((r, i) => r.plan !== plansBefore[i])).toBe(true);
    const asQuarter = convertPortfolioValueRows(updated, "month", "quarter");
    expect(asQuarter.find((r) => r.period === "Q3 2026")!.contributionPlan).toBe(30_000);
    expect(asQuarter.find((r) => r.period === "Q4 2026")!.contributionPlan).toBe(30_000);
  });

  it("пополнение 30000 за квартал даёт ровно 30000 в отображении", () => {
    const input: CapitalizationInput = {
      initialDeposit: 0,
      monthlyDeposit: 1_000,
      annualPercent: 12,
      termMonths: 6,
      reinvestGrowth: true,
    };
    const scheduleStart = new Date("2026-04-01");
    const base = applyCapitalizationToRows([], "month", input, scheduleStart);
    const binding = createCapitalizationBinding(input, base, scheduleStart);
    const updated = applyCapitalizationContributionChange(
      binding.canonicalMonthlyRows,
      binding,
      "Q2 2026",
      "quarter",
      30_000,
      scheduleStart,
    );
    const display = convertPortfolioValueRows(updated, "month", "quarter");
    const row = display.find((r) => r.period === "Q2 2026");
    expect(row!.contributionPlan).toBe(30_000);
  });

  it("смена шага месяц↔год не меняет канонические помесячные данные", () => {
    const input: CapitalizationInput = {
      initialDeposit: 100_000,
      monthlyDeposit: 1_000,
      annualPercent: 12,
      termMonths: 12,
      reinvestGrowth: true,
    };
    const now = new Date("2026-06-01");
    const { canonicalMonthlyRows } = applyCapitalizationWithCanonical([], "month", input, now);
    const asYear = convertPortfolioValueRows(canonicalMonthlyRows, "month", "year");
    const backToMonth = convertPortfolioValueRows(canonicalMonthlyRows, "month", "month");
    expect(asYear.length).toBeGreaterThan(0);
    expect(backToMonth[1]!.contributionPlan).toBe(canonicalMonthlyRows[1]!.contributionPlan);
    expect(backToMonth[1]!.plan).toBe(canonicalMonthlyRows[1]!.plan);
  });
});
