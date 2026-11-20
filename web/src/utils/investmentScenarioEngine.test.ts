import { describe, expect, it } from "vitest";
import {
  DEFAULT_COMPARE_GLOBAL,
  DEFAULT_SCENARIOS,
} from "../types/investmentScenario";
import {
  computeIrrPercentAnnual,
  monthlyLoanPayment,
  rankScenarioResults,
  resolveDownPayment,
  simulateScenario,
} from "./investmentScenarioEngine";
import { generateMortgageSchedule } from "./mortgageSchedule";
import { applyMortgagePaymentFactAnchor } from "./mortgageSchedule";

describe("resolveDownPayment", () => {
  it("считает процент от цены", () => {
    expect(resolveDownPayment(20, true, 10_000_000)).toBe(2_000_000);
  });

  it("возвращает абсолютную сумму", () => {
    expect(resolveDownPayment(1_500_000, false, 10_000_000)).toBe(1_500_000);
  });
});

describe("monthlyLoanPayment", () => {
  it("положителен при ненулевом кредите", () => {
    expect(monthlyLoanPayment(1_000_000, 12, 60)).toBeGreaterThan(0);
  });
});

describe("computeIrrPercentAnnual", () => {
  it("находит ставку для простого потока", () => {
    const flows = [-1_000_000, 0, 0, 0, 0, 1_500_000];
    const irr = computeIrrPercentAnnual(flows);
    expect(irr).toBeGreaterThan(0);
  });
});

describe("simulateScenario", () => {
  it("вклад растёт выше начального капитала", () => {
    const deposit = DEFAULT_SCENARIOS.find((s) => s.assetType === "deposit")!;
    const result = simulateScenario(deposit, DEFAULT_COMPARE_GLOBAL);
    expect(result.netWealth).toBeGreaterThan(DEFAULT_COMPARE_GLOBAL.initialCash);
    expect(result.wealthByYear).toHaveLength(DEFAULT_COMPARE_GLOBAL.horizonYears);
    expect(result.irrPercent).toBeGreaterThan(0);
  });

  it("квартира и авто дают разные результаты", () => {
    const apt = DEFAULT_SCENARIOS.find((s) => s.assetType === "real_estate")!;
    const car = DEFAULT_SCENARIOS.find((s) => s.assetType === "vehicle")!;
    const aptResult = simulateScenario(apt, DEFAULT_COMPARE_GLOBAL);
    const carResult = simulateScenario(car, DEFAULT_COMPARE_GLOBAL);
    expect(aptResult.netWealth).not.toBe(carResult.netWealth);
  });

  it("пересчитывает при изменении горизонта", () => {
    const deposit = DEFAULT_SCENARIOS.find((s) => s.assetType === "deposit")!;
    const short = simulateScenario(deposit, { ...DEFAULT_COMPARE_GLOBAL, horizonYears: 3 });
    const long = simulateScenario(deposit, { ...DEFAULT_COMPARE_GLOBAL, horizonYears: 8 });
    expect(long.netWealth).toBeGreaterThan(short.netWealth);
  });

  it("учитывает расписание ипотеки для недвижимости", () => {
    const apt = DEFAULT_SCENARIOS.find((s) => s.assetType === "real_estate")!;
    const global = { ...DEFAULT_COMPARE_GLOBAL, horizonYears: 5 };
    const schedule = generateMortgageSchedule(
      apt.params as import("../types/investmentScenario").RealEstateScenarioParams,
      global,
      new Date(2026, 0, 1),
    );
    const plain = simulateScenario(apt, global);
    const withSchedule = simulateScenario(apt, global, { mortgageSchedule: schedule });
    expect(withSchedule.netWealth).toBeGreaterThan(0);
    expect(withSchedule.wealthByYear).toHaveLength(global.horizonYears);
    expect(typeof plain.netWealth).toBe("number");
  });

  it("меняет результат при повышенном фактическом платеже в расписании", () => {
    const apt = DEFAULT_SCENARIOS.find((s) => s.assetType === "real_estate")!;
    const global = { ...DEFAULT_COMPARE_GLOBAL, horizonYears: 5 };
    const params = apt.params as import("../types/investmentScenario").RealEstateScenarioParams;
    const schedule = generateMortgageSchedule(params, global, new Date(2026, 0, 1));
    const principal = Math.max(
      0,
      params.propertyValue -
        resolveDownPayment(params.downPayment, params.downPaymentIsPercent, params.propertyValue),
    );
    const boosted = applyMortgagePaymentFactAnchor(
      schedule,
      12,
      schedule[12]!.mortgagePaymentFact + 80_000,
      params.mortgageRate,
      principal,
    );
    const base = simulateScenario(apt, global, { mortgageSchedule: schedule });
    const adjusted = simulateScenario(apt, global, { mortgageSchedule: boosted });
    expect(boosted[12]!.loanBodyFact).toBeLessThan(schedule[12]!.loanBodyFact);
    expect(adjusted.wealthByYear.some((w, i) => w !== base.wealthByYear[i])).toBe(true);
  });
});

describe("rankScenarioResults", () => {
  it("определяет победителя и аутсайдера", () => {
    const ranked = rankScenarioResults([
      { netWealth: 3_000_000, irrPercent: 10, wealthByYear: [], externalCashFlows: [] },
      { netWealth: 5_000_000, irrPercent: 15, wealthByYear: [], externalCashFlows: [] },
      { netWealth: 2_000_000, irrPercent: 5, wealthByYear: [], externalCashFlows: [] },
    ]);
    expect(ranked.winnerIndex).toBe(1);
    expect(ranked.loserIndex).toBe(2);
  });
});
