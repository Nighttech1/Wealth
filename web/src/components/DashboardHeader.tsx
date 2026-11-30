import { LastSynchronization } from "./settings/Synchronization";
import { useValuation } from "../context/ValuationContext";
import { useMemo, useState } from "react";
import { useDirectorValues } from "../services/directorValues";
import { annualInvestmentReturn, annualPercent } from "./assets/annualInvestmentReturn";
import { FinancialGoalsBlock } from "./assets/FinancialGoalsBlock";
import { PurchasePlanModal, PurchasePlanWidget } from "./assets/PurchasePlanModal";
import type { AssetCategory } from "../types/asset";

import { PerformanceSummary } from "./assets/PerformanceSummary";
import type { BookPortfolio } from "./assets/portfolioBook";
import type { Balance } from "./assets/BankBalances";

interface DashboardHeaderProps {
  performance?:BookPortfolio[];
  breakdown?: React.ReactNode;
  sources?: Balance[];
  refreshGoals?:()=>void;
  netWorthRub: number;
  currency: string;
  categories?: AssetCategory[];
}

export function DashboardHeader({ netWorthRub, categories = [], sources = [],refreshGoals, breakdown, performance }: DashboardHeaderProps) {
  const {money:formatRub, rates}=useValuation();
  const manualValues = useDirectorValues();
  const annual = useMemo(() => annualInvestmentReturn(performance ?? [], rates), [performance,rates,manualValues]);
  const displayDay = (s: string) => s.split("-").reverse().join(".");
  const [purchasePlanOpen, setPurchasePlanOpen] = useState(false);

  return (
    <header className="glass-card relative overflow-visible p-6 md:p-8 shadow-glow">
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl bg-gradient-to-br from-cyan-500/10 via-transparent to-transparent"
        aria-hidden
      />
      <div className="relative mb-2 flex justify-end"><LastSynchronization /></div>
      <div className="relative flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-slate-500">
            Wealth Symmetry
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-white md:text-4xl">
            АКТИВЫ
          </h1>
          <div className="wealth-assets-overview mt-5 flex flex-wrap items-end gap-4">
            <div className="min-w-0">
              <h2 className="text-sm text-slate-300">Медиана годовой доходности активов</h2>
              <p data-testid="annual-median" data-covered={annual.covered} data-eligible={annual.eligible} className="mt-1 break-words font-mono text-4xl font-semibold text-cyan-400 md:text-5xl">
                {annualPercent(annual.median)}
              </p>
              <p className="mt-2 text-sm text-slate-300">По сумме вложений, годовых · <strong data-testid="annual-weighted">{annualPercent(annual.weighted)}</strong></p>
              <p className="mt-1 text-xs text-slate-400">Учтено позиций {annual.covered} из {annual.eligible}
                {annual.incomplete > 0 && <> · неполный прогноз выплат у {annual.incomplete}</>}</p>
            </div>
            {performance && <PerformanceSummary portfolios={performance}/>}
          </div>
          <details className="mt-3 max-w-prose text-sm text-slate-400">
            <summary className="cursor-pointer text-cyan-200">Как считается доходность</summary>
            {annual.firstValuation && annual.lastValuation ? <>
              <p className="mt-2">Оценки позиций на {displayDay(annual.firstValuation)}{annual.lastValuation!==annual.firstValuation && " — "+displayDay(annual.lastValuation)}.</p>
              <p>Выплаты учтённых позиций за текущий год · получено {formatRub(annual.received)}, ожидается {formatRub(annual.expected)} по известному календарю и ручным планам.</p>
            </> : <p className="mt-2">Нужны датированные покупки и текущая оценка. Для ручной позиции укажи вложения в истории её стоимости.</p>}
            <p className="mt-2">Валюта расчёта — рубли. Для каждой открытой позиции годовая ставка XIRR уравнивает стоимость покупок и комиссий со стоимостью продаж, текущей оценкой и выплатами за текущий календарный год. Каждый поток приводится к одной дате по фактическому числу дней в базе 365. Цена в прогнозе фиксируется на дату последней оценки.</p>
            <p className="mt-2">Медиана — середина отсортированного ряда ставок. Для доходности по сумме вложений в один расчёт входят все потоки учтённых позиций. Пополнения брокерского счёта и свободные рубли исключаются.</p>
            <p className="mt-2">Выплаты до даты оценки берутся из истории, будущие до 31 декабря — из известного календаря по текущему количеству бумаг. Для ручных активов учитываются фактические выплаты и планы до конца года. В текущем месяце в прогноз входит только ещё не полученная часть плана. Доходность с ожидаемыми выплатами является прогнозной. При нехватке данных о вложениях позиция пропускается.</p>
            <p className="mt-2">Стоимость активов · <span data-testid="portfolio-total">{formatRub(netWorthRub)}</span></p>
          </details>
          {breakdown}
            <div className="mt-4">
              <PurchasePlanWidget
                categories={categories}
                onOpen={() => setPurchasePlanOpen(true)}
              />
            </div>
        </div>
        <div className="w-full shrink-0 lg:min-w-[min(100%,42rem)] lg:max-w-3xl lg:border-l lg:border-slate-800/80 lg:pl-8">
          <FinancialGoalsBlock sources={sources} refresh={refreshGoals} />
        </div>
      </div>
      <PurchasePlanModal
        open={purchasePlanOpen}
        onClose={() => setPurchasePlanOpen(false)}
        categories={categories}
      />
    </header>
  );
}
