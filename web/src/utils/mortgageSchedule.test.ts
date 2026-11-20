import { describe, expect, it } from "vitest";
import { DEFAULT_COMPARE_GLOBAL } from "../types/investmentScenario";
import type { RealEstateScenarioParams } from "../types/investmentScenario";
import {
  applyLoanBodyFactAnchor,
  applyMortgagePaymentFactAnchor,
  generateMortgageSchedule,
} from "./mortgageSchedule";
import { resolveDownPayment } from "./investmentScenarioEngine";

const RE_PARAMS: RealEstateScenarioParams = {
  type: "real_estate",
  propertyValue: 10_000_000,
  downPayment: 20,
  downPaymentIsPercent: true,
  mortgageRate: 18,
  priceGrowthRate: 5,
  rentalIncomeMonthly: 50_000,
  expensesMonthly: 10_000,
};

describe("generateMortgageSchedule", () => {
  it("создаёт строки по числу месяцев горизонта", () => {
    const global = { ...DEFAULT_COMPARE_GLOBAL, horizonYears: 5 };
    const rows = generateMortgageSchedule(RE_PARAMS, global, new Date(2026, 0, 1));
    expect(rows).toHaveLength(60);
    expect(rows[0]!.mortgagePaymentPlan).toBeGreaterThan(0);
    expect(rows[59]!.loanBodyPlan).toBeLessThan(rows[0]!.loanBodyPlan);
  });
});

describe("applyLoanBodyFactAnchor", () => {
  it("пересчитывает остаток и платежи после якоря", () => {
    const global = { ...DEFAULT_COMPARE_GLOBAL, horizonYears: 5 };
    const schedule = generateMortgageSchedule(RE_PARAMS, global, new Date(2026, 0, 1));
    const anchorIndex = schedule.findIndex((r) => r.period.includes("2028") && r.period.startsWith("Дек"));
    expect(anchorIndex).toBeGreaterThan(0);

    const anchored = applyLoanBodyFactAnchor(schedule, anchorIndex, 1_500_000, RE_PARAMS.mortgageRate);
    expect(anchored[anchorIndex]!.loanBodyFact).toBe(1_500_000);
    expect(anchored[anchorIndex + 1]!.loanBodyFact).toBeLessThan(1_500_000);
    expect(anchored[anchorIndex + 1]!.mortgagePaymentFact).toBeGreaterThan(0);
  });
});

describe("applyMortgagePaymentFactAnchor", () => {
  it("уменьшает тело кредита и пересчитывает будущие платежи при повышенном платеже", () => {
    const global = { ...DEFAULT_COMPARE_GLOBAL, horizonYears: 5 };
    const schedule = generateMortgageSchedule(RE_PARAMS, global, new Date(2026, 0, 1));
    const index = 12;
    const principal = Math.max(
      0,
      RE_PARAMS.propertyValue -
        resolveDownPayment(RE_PARAMS.downPayment, RE_PARAMS.downPaymentIsPercent, RE_PARAMS.propertyValue),
    );
    const normalPayment = schedule[index]!.mortgagePaymentFact;
    const boosted = normalPayment + 50_000;

    const updated = applyMortgagePaymentFactAnchor(
      schedule,
      index,
      boosted,
      RE_PARAMS.mortgageRate,
      principal,
      "reduce_payment",
    );

    expect(updated[index]!.mortgagePaymentFact).toBe(boosted);
    expect(updated[index]!.loanBodyFact).toBeLessThan(schedule[index]!.loanBodyFact);
    expect(updated[index + 1]!.loanBodyFact).toBeLessThan(schedule[index + 1]!.loanBodyFact);
    expect(updated[index + 1]!.mortgagePaymentFact).toBeLessThan(schedule[index + 1]!.mortgagePaymentPlan);
  });

  it("при reduce_term сохраняет базовый платёж и закрывает кредит раньше", () => {
    const global = { ...DEFAULT_COMPARE_GLOBAL, horizonYears: 5 };
    const schedule = generateMortgageSchedule(RE_PARAMS, global, new Date(2026, 0, 1));
    const index = 12;
    const principal = Math.max(
      0,
      RE_PARAMS.propertyValue -
        resolveDownPayment(RE_PARAMS.downPayment, RE_PARAMS.downPaymentIsPercent, RE_PARAMS.propertyValue),
    );
    const boosted = schedule[index]!.mortgagePaymentPlan + 1_000_000;

    const updated = applyMortgagePaymentFactAnchor(
      schedule,
      index,
      boosted,
      RE_PARAMS.mortgageRate,
      principal,
      "reduce_term",
    );

    const basePayment = schedule[index]!.mortgagePaymentPlan;
    expect(updated[index + 1]!.mortgagePaymentFact).toBe(basePayment);

    const firstPaidOff = updated.findIndex((r, i) => i > index && r.loanBodyFact === 0);
    expect(firstPaidOff).toBeGreaterThan(index);
    expect(firstPaidOff).toBeLessThan(updated.length - 1);

    for (let i = firstPaidOff + 1; i < updated.length; i++) {
      expect(updated[i]!.loanBodyFact).toBe(0);
      expect(updated[i]!.mortgagePaymentFact).toBe(0);
    }

    expect(firstPaidOff).toBeGreaterThan(index);
    expect(firstPaidOff).toBeLessThan(updated.length - 1);
  });

  it("reduce_payment и reduce_term дают разные графики после переплаты", () => {
    const global = { ...DEFAULT_COMPARE_GLOBAL, horizonYears: 5 };
    const schedule = generateMortgageSchedule(RE_PARAMS, global, new Date(2026, 0, 1));
    const index = 12;
    const principal = Math.max(
      0,
      RE_PARAMS.propertyValue -
        resolveDownPayment(RE_PARAMS.downPayment, RE_PARAMS.downPaymentIsPercent, RE_PARAMS.propertyValue),
    );
    const boosted = schedule[index]!.mortgagePaymentPlan + 100_000;

    const reducePayment = applyMortgagePaymentFactAnchor(
      schedule,
      index,
      boosted,
      RE_PARAMS.mortgageRate,
      principal,
      "reduce_payment",
    );
    const reduceTerm = applyMortgagePaymentFactAnchor(
      schedule,
      index,
      boosted,
      RE_PARAMS.mortgageRate,
      principal,
      "reduce_term",
    );

    expect(reducePayment[index + 1]!.mortgagePaymentFact).toBeLessThan(
      reduceTerm[index + 1]!.mortgagePaymentFact,
    );
  });
});
