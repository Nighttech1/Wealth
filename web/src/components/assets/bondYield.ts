import type { Holding } from "./portfolioBook";
import { annualMoneyWeightedRate } from "./annualInvestmentReturn";

const moscow = new Intl.DateTimeFormat("sv-SE", {timeZone: "Europe/Moscow"});

/** GetPortfolio supplies a clean MoneyValue. Quote it against the remaining principal in the same currency. */
export function bondQuote(item: Holding) {
  const input = item.price == null ? NaN : Number(item.price);
  const clean = Number.isFinite(input) && input >= 0 ? input : null;
  const projection = item.bondProjection;
  const nominal = Number(projection?.nominal);
  const comparable = item.currency && projection?.currency?.toUpperCase() === item.currency.toUpperCase();
  const points = clean != null && comparable && Number.isFinite(nominal) && nominal > 0 ? 100 * clean / nominal : null;
  return {clean, points};
}

export function bondYield(item: Holding, observedAt?: string) {
  const projection = item.bondProjection;
  const terms = projection?.terms;
  const unavailable = (reason: string) => ({ rate: null, reason });
  if (!projection || !terms) return unavailable(projection?.reason ?? "Нет подтверждённого графика будущих платежей.");
  if (!observedAt || !Number.isFinite(Date.parse(observedAt)) || moscow.format(new Date(observedAt)) !== projection.asOf)
    return unavailable("Дата оценки и дата графика не согласованы.");
  if (!item.currency || terms.currency.toUpperCase() !== item.currency.toUpperCase())
    return unavailable("Валюта графика отличается от валюты оценки.");
  const {clean} = bondQuote(item);
  if (clean == null || item.accrued == null || !Number.isFinite(Number(item.accrued)))
    return unavailable("Для расчёта нужны чистая цена и НКД на дату оценки.");
  const dirty = clean + Number(item.accrued);
  if (dirty <= 0 || !terms.payments.length || terms.payments.some(p =>
    !Number.isFinite(Date.parse(p.day)) || p.day <= projection.asOf || !(Number(p.amount) > 0)))
    return unavailable("Цена с НКД или будущие денежные потоки не подтверждены.");
  const rate = annualMoneyWeightedRate([{day: projection.asOf, amount: -dirty},
    ...terms.payments.map(p => ({day:p.day, amount:Number(p.amount)}))]);
  return rate == null ? unavailable("По известным платежам ставку определить не удалось.") : {rate, reason:""};
}
