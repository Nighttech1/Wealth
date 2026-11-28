import { Coins, CalendarDays, TrendingUp } from "lucide-react";
import { useState } from "react";
import { useValuation } from "../../context/ValuationContext";
import type { BookPortfolio } from "./portfolioBook";
import { aggregateHoldingReturn, calendarYearPayoutReturn, portfolioSummary } from "./portfolioPerformance";

const percentFormat = new Intl.NumberFormat("ru-RU", {maximumFractionDigits:2});

export function PerformanceSummary({ portfolios }: {portfolios:BookPortfolio[]}) {
  const {income,hasIncome,change}=portfolioSummary(portfolios);
  const fx=useValuation();
  const amount=fx.total(income);
  const [showPercent, setShowPercent] = useState(true);
  const total = aggregateHoldingReturn(portfolios, fx.convert);
  const annual = calendarYearPayoutReturn(portfolios, fx.convert);
  const value = showPercent ? total.percent : total.amount;
  return <dl className="wealth-performance">
    <div>
      <dt>
        <button type="button" className="flex items-center gap-1 text-cyan-300 hover:underline"
          aria-pressed={showPercent} aria-label={`Полная доходность. Показать ${showPercent ? "в " + fx.currency : "в процентах"}`}
          title="Изменение цены с покупки, полученная прибыль и прогноз выплат на следующие 12 месяцев. Процент рассчитан от общей суммы вложений по учтённым позициям."
          onClick={() => setShowPercent(!showPercent)}>
          <TrendingUp aria-hidden/>Полная доходность <span aria-hidden>{showPercent ? "%" : fx.currency}</span>
        </button>
      </dt>
      <dd>{value == null ? "—" : showPercent ? percentFormat.format(value) + " %" : fx.money(value, fx.currency)}</dd>
      {total.covered < total.count && <dd><small className="font-normal text-slate-400">Учтено позиций {total.covered} из {total.count}</small></dd>}
    </div>
    <div tabIndex={0} title="Полученные с 1 января выплаты и ожидаемые до 31 декабря по текущим позициям. Процент от текущей стоимости портфелей.">
      <dt><CalendarDays aria-hidden/>Ожидаемая доходность за {annual.year}</dt>
      <dd>{annual.percent == null ? "Нет данных" : percentFormat.format(annual.percent) + " %"}</dd>
      {annual.amount != null && <dd><small className="font-normal text-slate-400">
        {fx.money(annual.amount, fx.currency)} выплат{annual.complete ? "" : " · неполные данные"}
      </small></dd>}
    </div>
    <div tabIndex={0} title="Прибыль · исполненные выплаты брокера с отдельными удержаниями по доходу и внесённая вручную фактическая прибыль за доступную историю">
      <dt><Coins aria-hidden/>Доход за доступную историю</dt>
      <dd>{hasIncome && amount!=null ? fx.money(amount,fx.currency) : "Нет данных"}</dd>
    </div>
    <div tabIndex={0} title="К прошлому месяцу · изменение стоимости относительно последней оценки прошлого месяца, включая пополнения и выводы">
      <dt><CalendarDays aria-hidden/>Изменение за месяц</dt>
      <dd>{change==null ? "Нет базы" : (change>0?"+":"")+fx.money(change)}</dd>
    </div>
  </dl>;
}
