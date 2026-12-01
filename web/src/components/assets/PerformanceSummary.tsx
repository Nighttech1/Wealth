import { useId, useState } from "react";
import { useValuation } from "../../context/ValuationContext";
import type { BookPortfolio } from "./portfolioBook";
import { performanceLabels } from "./performanceLabels";
import { aggregateHoldingReturn, calendarYearPayoutReturn, portfolioSummary } from "./portfolioPerformance";

import { annualPercent, type annualInvestmentReturn } from "./annualInvestmentReturn";

const percentFormat = new Intl.NumberFormat("ru-RU", {maximumFractionDigits:2});
type Metric = keyof typeof performanceLabels;

const portfolioMetrics = ["total", "annual", "income", "change"] as const;
const overviewMetrics = ["total", "annual", "median", "income", "change", "weighted"] as const;

export function PerformanceSummary({ portfolios, returns }: {
  portfolios: BookPortfolio[];
  returns?: ReturnType<typeof annualInvestmentReturn>;
}) {
  const fx = useValuation();
  const [showPercent, setShowPercent] = useState(true);
  const [open, setOpen] = useState<Metric | null>(null);
  const tooltipId = useId();
  const {income, hasIncome, change} = portfolioSummary(portfolios);
  const amount = fx.total(income);
  const full = aggregateHoldingReturn(portfolios, fx.convert);
  const annual = calendarYearPayoutReturn(portfolios, fx.convert);
  const fullValue = showPercent ? full.percent : full.amount;
  const values: Record<Metric, string> = {
    total: fullValue == null ? "—" : showPercent ? percentFormat.format(fullValue) + " %" : fx.money(fullValue, fx.currency),
    annual: annual.percent == null ? "—" : percentFormat.format(annual.percent) + " %",
    income: hasIncome && amount != null ? fx.money(amount, fx.currency) : "—",
    median: annualPercent(returns?.median ?? null),
    weighted: annualPercent(returns?.weighted ?? null),
    change: change == null ? "—" : (change > 0 ? "+" : "") + fx.money(change),
  };

  const coverage = full.covered < full.count ? `Учтено позиций ${full.covered} из ${full.count}` : "";
  const notes: Partial<Record<Metric, string>> = {
    total: coverage,
    annual: [annual.amount != null && fx.money(annual.amount, fx.currency) + " выплат", !annual.complete && "Неполные данные"].filter(Boolean).join(" · "),
    change: change == null ? "Нет оценки за прошлый месяц" : "",
  };

  return <div className="wealth-performance-wrap"><dl className="wealth-performance">
    {(returns ? overviewMetrics : portfolioMetrics).map(key => {
      const { icon: Icon, name, formula } = performanceLabels[key];
      const label = key === "annual" ? name + " за " + annual.year : name;
      const switchHint = key === "total" ? ". Показать " + (showPercent ? "в " + fx.currency : "в процентах") : "";
      return <div data-metric={key} key={key} onMouseEnter={() => setOpen(key)}
        onMouseLeave={() => setOpen(active => active === key ? null : active)}>
        <dt><button type="button" aria-label={label + ". " + values[key] + switchHint}
          aria-pressed={key === "total" ? showPercent : undefined}
          aria-describedby={open === key ? tooltipId : undefined}
          onFocus={() => setOpen(key)} onBlur={() => setOpen(null)}
          onKeyDown={e => {if (e.key === "Escape") setOpen(null);}}
          onClick={() => {setOpen(key); if (key === "total") setShowPercent(previous => !previous);}}>
          <Icon aria-hidden /><span className="sr-only">{label}</span>
        </button></dt>
        <dd data-testid={key === "median" || key === "weighted" ? "annual-" + key : undefined}
          data-covered={key === "median" ? returns?.covered : undefined}
          data-eligible={key === "median" ? returns?.eligible : undefined}>{values[key]}</dd>
        {key === "median" && returns && <dd className="wealth-coverage" aria-label={`Учтено позиций ${returns.covered} из ${returns.eligible}`}>{returns.covered}/{returns.eligible}</dd>}
        {key === "total" && coverage && <dd className="wealth-coverage" aria-label={coverage}>{full.covered}/{full.count}</dd>}
        {key === "annual" && annual.amount != null && <dd className="wealth-coverage"
          aria-label={fx.money(annual.amount, fx.currency) + " выплат" + (annual.complete ? "" : ", неполные данные")}>
          {annual.complete ? "" : "≈ "}{fx.money(annual.amount, fx.currency)}
        </dd>}
        {open === key && <dd className="wealth-metric-tip" id={tooltipId} role="tooltip">
          <strong>{label}</strong><span>{formula}</span>{notes[key] && <small>{notes[key]}</small>}
        </dd>}
      </div>;
    })}
  </dl></div>;
}
