import { Coins, CalendarDays } from "lucide-react";
import { useValuation } from "../../context/ValuationContext";
import type { BookPortfolio } from "./portfolioBook";
import { portfolioSummary } from "./portfolioPerformance";

export function PerformanceSummary({ portfolios }: {portfolios:BookPortfolio[]}) {
  const {income,hasIncome,change}=portfolioSummary(portfolios);
  const fx=useValuation();
  const amount=fx.total(income);
  return <dl className="wealth-performance">
    <div tabIndex={0} title="Прибыль · исполненные выплаты брокера с отдельными удержаниями по доходу и внесённая вручную фактическая прибыль за доступную историю">
      <dt><Coins aria-hidden/><span className="sr-only">Прибыль</span></dt>
      <dd>{hasIncome && amount!=null ? fx.money(amount,fx.currency) : "Нет данных"}</dd>
    </div>
    <div tabIndex={0} title="К прошлому месяцу · изменение стоимости относительно последней оценки прошлого месяца, включая пополнения и выводы">
      <dt><CalendarDays aria-hidden/><span className="sr-only">К прошлому месяцу</span></dt>
      <dd>{change==null ? "Нет базы" : (change>0?"+":"")+fx.money(change)}</dd>
    </div>
  </dl>;
}
