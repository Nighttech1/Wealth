import type { Position } from "./BankBalances";

export function cashQuote(position: Position, rates: Record<string, number>, reportingCurrency: string) {
  const unit = position.instrument?.toUpperCase();
  if (!unit) return {};
  const price = unit === reportingCurrency ? 1 :
    rates[unit] > 0 && rates[reportingCurrency] > 0 ? rates[unit] / rates[reportingCurrency] : null;
  const cost = unit === reportingCurrency ? 1 : Number(position.cashUnitCosts?.[reportingCurrency]);
  const averagePrice = Number.isFinite(cost) && cost > 0 ? String(cost) : undefined;
  const quantity = Number(position.quantity);
  return {
    cashUnit: unit, currency: reportingCurrency, price: price == null ? null : String(price), averagePrice,
    gainPercent: price != null && averagePrice ? String(100 * (price - cost) / cost) : undefined,
    priceGain: price != null && averagePrice && quantity > 0 ? String(quantity * (price - cost)) : undefined,
  };
}
