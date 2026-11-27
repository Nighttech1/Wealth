import { formatRub } from "../../utils/format";
import type { BookPortfolio } from "./portfolioBook";
import { portfolioSummary } from "./portfolioPerformance";

export function PerformanceSummary({ portfolios }: {portfolios:BookPortfolio[]}) {
  const {income,hasIncome,change}=portfolioSummary(portfolios);
  const amounts=[...income].sort(([a],[b])=>a==="rub"?-1:b==="rub"?1:a.localeCompare(b));
  return <dl className="wealth-performance">
    <div title="Выплаты брокера до налогов и внесённая вручную фактическая прибыль за доступную историю">
      <dt>Полученная прибыль</dt>
      <dd>{hasIncome ? amounts.length ? amounts.map(([ccy,value])=>ccy==="rub"?formatRub(value):new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2}).format(value)+" "+ccy.toUpperCase()).join(" + ") : formatRub(0) : "Нет данных"}</dd>
    </div>
    <div title="Изменение стоимости относительно последней оценки прошлого месяца, включая пополнения и выводы">
      <dt>К прошлому месяцу</dt>
      <dd>{change==null ? "Нет базы" : (change>0?"+":"")+formatRub(change)}</dd>
    </div>
  </dl>;
}
