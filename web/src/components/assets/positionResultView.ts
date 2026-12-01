import type { PortfolioPeriodResult } from "./periodResult";

export type PositionResult = PortfolioPeriodResult["positions"][number];
export type PositionStatus = PositionResult["status"];
export type ResultSort = "groups" | "gain" | "loss" | "rate" | "size" | "small" | "name";
export const statusNames: Record<PositionStatus | "all", string> = {
  all: "Все", positive: "В плюсе", negative: "В минусе", zero: "Без изменений", unknown: "Нет данных",
};
const plain = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2});
const signed = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2, signDisplay: "exceptZero"});
export function showNumber(value: number | null, sign = false) {
  return value == null || !Number.isFinite(value) ? "—" : (sign ? signed : plain).format(value);
}
export const moneyUnit = (code: string) => ({RUB:"₽", USD:"$", EUR:"€"}[code] ?? code);
export function showMoney(value: number | null, currency: string, sign = false) {
  return value == null ? "—" : showNumber(value, sign) + " " + moneyUnit(currency);
}
export function roundedMoney(value:number) {
  return Math.sign(value) * Math.round(Math.abs(value) * 100 + Number.EPSILON * Math.abs(value) * 100);
}
export function orderPositions(rows: PositionResult[], sort: ResultSort) {
  if (sort === "groups") return rows;
  if (sort === "name") return [...rows].sort((a,b) => a.item.name.localeCompare(b.item.name,"ru"));
  function value(row: PositionResult) {
    if (sort === "size" || sort === "small") return row.item.unpriced ? null : row.item.valueRub;
    if (sort === "rate") return row.percent;
    return row.amount == null ? null : roundedMoney(row.amount);
  }
  const direction = sort === "loss" || sort === "small" ? 1 : -1;
  return [...rows].sort((a,b) => {
    const x = value(a), y = value(b);
    if (x == null) return y == null ? 0 : 1;
    if (y == null) return -1;
    return direction * (x-y);
  });
}

export function knownSum(rows: PositionResult[], field: "amount" | "received" | "priceChange") {
  const known = rows.flatMap(row => row[field] == null ? [] : [row[field]]);
  return { value: known.length ? known.reduce((sum,n) => sum+n,0) : null, count:known.length, total:rows.length };
}
