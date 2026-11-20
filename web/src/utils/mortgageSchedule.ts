import type { CompareGlobalSettings, RealEstateScenarioParams } from "../types/investmentScenario";
import type { MortgageScheduleRow } from "../types/mortgageSchedule";
import { buildMonthPeriodLabels } from "./capitalizationPlan";
import { monthlyLoanPayment, resolveDownPayment } from "./investmentScenarioEngine";

function roundMoney(n: number): number {
  return Math.round(n);
}

/** Остаток долга на начало месяца periodIndex */
export function getPeriodStartLoanBalance(
  schedule: MortgageScheduleRow[],
  periodIndex: number,
  initialLoanPrincipal: number,
): number {
  if (periodIndex <= 0) return initialLoanPrincipal;
  const prev = schedule[periodIndex - 1]!;
  return prev.loanBodyFact ?? prev.loanBodyPlan;
}

function amortizeForward(
  rows: MortgageScheduleRow[],
  fromIndex: number,
  startBalance: number,
  mortgageRatePercent: number,
): void {
  const r = mortgageRatePercent / 100 / 12;
  let balance = startBalance;
  const remainingMonths = rows.length - fromIndex;

  if (remainingMonths <= 0) return;

  if (balance <= 0) {
    for (let i = fromIndex; i < rows.length; i++) {
      rows[i]!.mortgagePaymentFact = 0;
      rows[i]!.loanBodyFact = 0;
    }
    return;
  }

  const payment = monthlyLoanPayment(balance, mortgageRatePercent, remainingMonths);

  for (let i = fromIndex; i < rows.length; i++) {
    let interest = balance * r;
    let principalPay = payment - interest;
    if (balance <= 0) {
      interest = 0;
      principalPay = 0;
    } else if (principalPay > balance) {
      principalPay = balance;
    } else if (principalPay < 0) {
      principalPay = 0;
    }
    balance = Math.max(0, balance - principalPay);
    rows[i]!.mortgagePaymentFact = roundMoney(payment);
    rows[i]!.loanBodyFact = roundMoney(balance);
  }
}

/** Сокращение срока: фиксированный ежемесячный платёж до полного погашения */
function amortizeForwardFixedPayment(
  rows: MortgageScheduleRow[],
  fromIndex: number,
  startBalance: number,
  fixedPayment: number,
  mortgageRatePercent: number,
): void {
  const r = mortgageRatePercent / 100 / 12;
  let balance = startBalance;

  for (let i = fromIndex; i < rows.length; i++) {
    if (balance <= 0) {
      rows[i]!.mortgagePaymentFact = 0;
      rows[i]!.loanBodyFact = 0;
      continue;
    }

    const interest = balance * r;
    let payment = fixedPayment;
    let principalPay = payment - interest;
    if (principalPay > balance) {
      payment = roundMoney(balance + interest);
      principalPay = balance;
    } else if (principalPay < 0) {
      principalPay = 0;
    }
    balance = Math.max(0, balance - principalPay);
    rows[i]!.mortgagePaymentFact = roundMoney(payment);
    rows[i]!.loanBodyFact = roundMoney(balance);
  }
}

/** Генерирует помесячное расписание ипотеки от текущего месяца */
export function generateMortgageSchedule(
  params: RealEstateScenarioParams,
  global: CompareGlobalSettings,
  now = new Date(),
): MortgageScheduleRow[] {
  const months = global.horizonYears * 12;
  if (months <= 0) return [];

  const down = resolveDownPayment(
    params.downPayment,
    params.downPaymentIsPercent,
    params.propertyValue,
  );
  const loanPrincipal = Math.max(0, params.propertyValue - down);
  const payment = monthlyLoanPayment(loanPrincipal, params.mortgageRate, months);
  const periods = buildMonthPeriodLabels(now, months);

  let propertyValue = params.propertyValue;
  let loanBalance = loanPrincipal;
  const monthlyGrowth = params.priceGrowthRate / 100 / 12;
  const mortgageRate = params.mortgageRate / 100 / 12;

  const rows: MortgageScheduleRow[] = [];

  for (let m = 0; m < months; m++) {
    if (m > 0) {
      propertyValue *= 1 + monthlyGrowth;
    }

    let interest = loanBalance * mortgageRate;
    let principalPay = payment - interest;
    if (loanBalance <= 0) {
      interest = 0;
      principalPay = 0;
    } else if (principalPay > loanBalance) {
      principalPay = loanBalance;
    }
    const nextBalance = Math.max(0, loanBalance - principalPay);

    rows.push({
      period: periods[m]!,
      propertyValuePlan: roundMoney(propertyValue),
      propertyValueFact: roundMoney(propertyValue),
      mortgagePaymentPlan: roundMoney(payment),
      mortgagePaymentFact: roundMoney(payment),
      loanBodyPlan: roundMoney(nextBalance),
      loanBodyFact: roundMoney(nextBalance),
    });

    loanBalance = nextBalance;
  }

  return rows;
}

/**
 * Якорь по факту тела кредита: задаёт остаток на выбранный месяц
 * и пересчитывает платежи и остаток на все последующие месяцы.
 */
export function applyLoanBodyFactAnchor(
  schedule: MortgageScheduleRow[],
  periodIndex: number,
  loanBodyFact: number,
  mortgageRatePercent: number,
): MortgageScheduleRow[] {
  if (periodIndex < 0 || periodIndex >= schedule.length) return schedule;

  const next = schedule.map((r) => ({ ...r }));
  next[periodIndex]!.loanBodyFact = roundMoney(Math.max(0, loanBodyFact));

  const remainingMonths = next.length - periodIndex - 1;
  if (remainingMonths <= 0) return next;

  amortizeForward(next, periodIndex + 1, next[periodIndex]!.loanBodyFact, mortgageRatePercent);

  return next;
}

export type OverpaymentStrategy = "reduce_payment" | "reduce_term";

/**
 * Якорь по факту платежа: пересчитывает тело кредита в этом месяце
 * и все последующие платежи/остатки.
 */
export function applyMortgagePaymentFactAnchor(
  schedule: MortgageScheduleRow[],
  periodIndex: number,
  mortgagePaymentFact: number,
  mortgageRatePercent: number,
  initialLoanPrincipal: number,
  strategy: OverpaymentStrategy = "reduce_payment",
): MortgageScheduleRow[] {
  if (periodIndex < 0 || periodIndex >= schedule.length) return schedule;

  const next = schedule.map((r) => ({ ...r }));
  const r = mortgageRatePercent / 100 / 12;
  const startBalance = getPeriodStartLoanBalance(next, periodIndex, initialLoanPrincipal);
  const payment = roundMoney(Math.max(0, mortgagePaymentFact));
  const basePayment = next[periodIndex]!.mortgagePaymentPlan;

  next[periodIndex]!.mortgagePaymentFact = payment;

  let interest = startBalance * r;
  let principalPay = payment - interest;
  if (startBalance <= 0) {
    principalPay = 0;
  } else if (principalPay > startBalance) {
    principalPay = startBalance;
  } else if (principalPay < 0) {
    principalPay = 0;
  }
  const endBalance = Math.max(0, startBalance - principalPay);
  next[periodIndex]!.loanBodyFact = roundMoney(endBalance);

  if (periodIndex + 1 >= next.length) return next;

  if (strategy === "reduce_term") {
    amortizeForwardFixedPayment(
      next,
      periodIndex + 1,
      endBalance,
      basePayment,
      mortgageRatePercent,
    );
  } else {
    amortizeForward(next, periodIndex + 1, endBalance, mortgageRatePercent);
  }

  return next;
}

export function findSchedulePeriodIndex(schedule: MortgageScheduleRow[], period: string): number {
  return schedule.findIndex((r) => r.period === period);
}
