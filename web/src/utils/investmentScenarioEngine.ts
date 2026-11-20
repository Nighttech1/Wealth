import type {
  CompareGlobalSettings,
  InvestmentScenario,
  RealEstateScenarioParams,
  SimulationResult,
  VehicleScenarioParams,
} from "../types/investmentScenario";
import type { MortgageScheduleRow } from "../types/mortgageSchedule";

export function resolveDownPayment(
  value: number,
  isPercent: boolean,
  basePrice: number,
): number {
  if (isPercent) return Math.round((basePrice * value) / 100);
  return Math.round(value);
}

/** Аннуитетный платёж по кредиту */
export function monthlyLoanPayment(
  principal: number,
  annualRatePercent: number,
  months: number,
): number {
  if (principal <= 0 || months <= 0) return 0;
  if (annualRatePercent <= 0) return principal / months;
  const r = annualRatePercent / 100 / 12;
  const factor = Math.pow(1 + r, months);
  return (principal * r * factor) / (factor - 1);
}

/** IRR (% годовых) по помесячным внешним потокам; cashFlows[0] — t=0 */
export function computeIrrPercentAnnual(cashFlows: number[]): number {
  if (cashFlows.length < 2) return 0;
  const hasPos = cashFlows.some((v) => v > 0);
  const hasNeg = cashFlows.some((v) => v < 0);
  if (!hasPos || !hasNeg) return 0;

  let rate = 0.01;
  for (let iter = 0; iter < 100; iter++) {
    let npv = 0;
    let dnpv = 0;
    for (let t = 0; t < cashFlows.length; t++) {
      const cf = cashFlows[t]!;
      const denom = Math.pow(1 + rate, t);
      npv += cf / denom;
      if (t > 0) dnpv -= (t * cf) / Math.pow(1 + rate, t + 1);
    }
    if (Math.abs(npv) < 1e-6) break;
    if (Math.abs(dnpv) < 1e-12) break;
    rate -= npv / dnpv;
    if (rate <= -0.99) rate = -0.99;
    if (rate > 10) rate = 10;
  }

  return Math.round((Math.pow(1 + rate, 12) - 1) * 10000) / 100;
}

function netWorth(assetValue: number, loanBalance: number, cash: number): number {
  return assetValue + cash - loanBalance;
}

function growCash(cash: number, annualRatePercent: number): number {
  return cash * (1 + annualRatePercent / 100 / 12);
}

function simulateDeposit(global: CompareGlobalSettings): SimulationResult {
  const months = global.horizonYears * 12;
  const externalCashFlows = new Array<number>(months + 1).fill(0);
  externalCashFlows[0] = -global.initialCash;

  let cash = global.initialCash;
  const wealthByYear: number[] = [];
  const monthlyRate = global.opportunityCostRate / 100 / 12;

  for (let m = 1; m <= months; m++) {
    cash *= 1 + monthlyRate;
    if (m % 12 === 0) {
      wealthByYear.push(Math.round(cash));
    }
  }

  externalCashFlows[months] = cash;
  return {
    netWealth: Math.round(cash),
    irrPercent: computeIrrPercentAnnual(externalCashFlows),
    wealthByYear,
    externalCashFlows,
  };
}

function simulateRealEstate(
  global: CompareGlobalSettings,
  params: RealEstateScenarioParams,
  schedule?: MortgageScheduleRow[],
): SimulationResult {
  const months = global.horizonYears * 12;
  const down = Math.min(
    resolveDownPayment(params.downPayment, params.downPaymentIsPercent, params.propertyValue),
    global.initialCash,
  );
  const loanPrincipal = Math.max(0, params.propertyValue - down);
  const defaultPayment = monthlyLoanPayment(loanPrincipal, params.mortgageRate, months);

  let propertyValue = params.propertyValue;
  let loanBalance = loanPrincipal;
  let cash = global.initialCash - down;
  const externalCashFlows = new Array<number>(months + 1).fill(0);
  externalCashFlows[0] = -global.initialCash;
  const wealthByYear: number[] = [];

  const monthlyGrowth = params.priceGrowthRate / 100 / 12;
  const mortgageRate = params.mortgageRate / 100 / 12;
  const netRent = params.rentalIncomeMonthly - params.expensesMonthly;

  for (let m = 1; m <= months; m++) {
    const row = schedule?.[m - 1];
    let payment: number;

    if (row) {
      propertyValue = row.propertyValueFact || row.propertyValuePlan;
      loanBalance = row.loanBodyFact ?? row.loanBodyPlan;
      payment = row.mortgagePaymentFact || row.mortgagePaymentPlan;
    } else {
      propertyValue *= 1 + monthlyGrowth;
      payment = defaultPayment;
      let interest = loanBalance * mortgageRate;
      let principalPay = payment - interest;
      if (loanBalance <= 0) {
        interest = 0;
        principalPay = 0;
      } else if (principalPay > loanBalance) {
        principalPay = loanBalance;
      }
      loanBalance = Math.max(0, loanBalance - principalPay);
    }

    cash = growCash(cash, global.opportunityCostRate);

    const operatingOutflow = payment - netRent;
    cash -= operatingOutflow;
    if (cash < 0) {
      externalCashFlows[m] += cash;
      cash = 0;
    }

    if (m % 12 === 0) {
      wealthByYear.push(Math.round(netWorth(propertyValue, loanBalance, cash)));
    }
  }

  const finalWealth = netWorth(propertyValue, loanBalance, cash);
  externalCashFlows[months] += finalWealth;

  return {
    netWealth: Math.round(finalWealth),
    irrPercent: computeIrrPercentAnnual(externalCashFlows),
    wealthByYear,
    externalCashFlows,
  };
}

function simulateVehicle(
  global: CompareGlobalSettings,
  params: VehicleScenarioParams,
): SimulationResult {
  const months = global.horizonYears * 12;
  const down = Math.min(
    resolveDownPayment(params.downPayment, params.downPaymentIsPercent, params.vehiclePrice),
    global.initialCash,
  );
  const loanPrincipal = Math.max(0, params.vehiclePrice - down);
  const payment = monthlyLoanPayment(loanPrincipal, params.loanRate, months);

  let assetValue = params.vehiclePrice;
  let loanBalance = loanPrincipal;
  let cash = global.initialCash - down;
  const externalCashFlows = new Array<number>(months + 1).fill(0);
  externalCashFlows[0] = -global.initialCash;
  const wealthByYear: number[] = [];

  const monthlyDepreciation = params.depreciationRate / 100 / 12;
  const loanRate = params.loanRate / 100 / 12;

  for (let m = 1; m <= months; m++) {
    assetValue *= Math.max(0, 1 - monthlyDepreciation);
    cash = growCash(cash, global.opportunityCostRate);

    let interest = loanBalance * loanRate;
    let principalPay = payment - interest;
    if (loanBalance <= 0) {
      interest = 0;
      principalPay = 0;
    } else if (principalPay > loanBalance) {
      principalPay = loanBalance;
    }
    loanBalance = Math.max(0, loanBalance - principalPay);

    const operatingOutflow = payment + params.ownershipCostMonthly;
    cash -= operatingOutflow;
    if (cash < 0) {
      externalCashFlows[m] += cash;
      cash = 0;
    }

    if (m % 12 === 0) {
      wealthByYear.push(Math.round(netWorth(assetValue, loanBalance, cash)));
    }
  }

  const finalWealth = netWorth(assetValue, loanBalance, cash);
  externalCashFlows[months] += finalWealth;

  return {
    netWealth: Math.round(finalWealth),
    irrPercent: computeIrrPercentAnnual(externalCashFlows),
    wealthByYear,
    externalCashFlows,
  };
}

export interface SimulateScenarioOptions {
  mortgageSchedule?: MortgageScheduleRow[];
}

export function simulateScenario(
  scenario: InvestmentScenario,
  global: CompareGlobalSettings,
  options?: SimulateScenarioOptions,
): SimulationResult {
  if (scenario.params.type === "deposit") {
    return simulateDeposit(global);
  }
  if (scenario.params.type === "real_estate") {
    return simulateRealEstate(global, scenario.params, options?.mortgageSchedule);
  }
  return simulateVehicle(global, scenario.params);
}

export function rankScenarioResults(
  results: SimulationResult[],
): { winnerIndex: number | null; loserIndex: number | null } {
  if (results.length === 0) return { winnerIndex: null, loserIndex: null };
  let winnerIndex = 0;
  let loserIndex = 0;
  for (let i = 1; i < results.length; i++) {
    if (results[i]!.netWealth > results[winnerIndex]!.netWealth) winnerIndex = i;
    if (results[i]!.netWealth < results[loserIndex]!.netWealth) loserIndex = i;
  }
  if (results.length === 1) return { winnerIndex: 0, loserIndex: null };
  if (results[winnerIndex]!.netWealth === results[loserIndex]!.netWealth) {
    return { winnerIndex: null, loserIndex: null };
  }
  return { winnerIndex, loserIndex };
}
