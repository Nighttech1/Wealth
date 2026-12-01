import { LastSynchronization } from "./settings/Synchronization";
import { useValuation } from "../context/ValuationContext";
import { useMemo, useState } from "react";
import { useDirectorValues } from "../services/directorValues";
import { annualInvestmentReturn } from "./assets/annualInvestmentReturn";
import { FinancialGoalsBlock } from "./assets/FinancialGoalsBlock";
import { PurchasePlanModal, PurchasePlanWidget } from "./assets/PurchasePlanModal";
import type { AssetCategory } from "../types/asset";

import { PerformanceSummary } from "./assets/PerformanceSummary";
import type { ResultPeriod, PortfolioPeriodResult } from "./assets/periodResult";
import type { BookPortfolio } from "./assets/portfolioBook";
import type { Balance } from "./assets/BankBalances";

interface DashboardHeaderProps {
  performance?:BookPortfolio[];
  reports:PortfolioPeriodResult[];
  period:ResultPeriod;
  periodControl:React.ReactNode;
  breakdown?: React.ReactNode;
  sources?: Balance[];
  refreshGoals?:()=>void;
  netWorthRub: number | null;
  currency: string;
  categories?: AssetCategory[];
}

export function DashboardHeader({ netWorthRub, categories = [], sources = [],refreshGoals, breakdown, performance, reports, period, periodControl }: DashboardHeaderProps) {
  const {money:formatRub, rates}=useValuation();
  const manualValues = useDirectorValues();
  const annual = useMemo(() => annualInvestmentReturn(performance ?? [], rates), [performance,rates,manualValues]);
  const displayDay = (s: string) => s.split("-").reverse().join(".");
  const [purchasePlanOpen, setPurchasePlanOpen] = useState(false);

  return (
    <header className="glass-card relative overflow-visible p-4 sm:p-6 md:p-8 shadow-glow">
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl bg-gradient-to-br from-cyan-500/10 via-transparent to-transparent"
        aria-hidden
      />
      <div className="relative mb-2 flex justify-end"><LastSynchronization /></div>
      <div className="relative grid min-w-0 gap-6 lg:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] lg:items-start lg:gap-8">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-slate-500">
            Wealth Symmetry
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-white md:text-4xl">
            АКТИВЫ
          </h1>
          <div className="wealth-assets-overview mt-5 space-y-4">
            <div>
              <h2 className="text-sm text-slate-300">Общая стоимость активов</h2>
              <p data-testid="portfolio-total" className="mt-1 break-words font-mono text-4xl font-semibold text-cyan-400 md:text-5xl">{netWorthRub === null ? "—" : formatRub(netWorthRub)}</p>
            </div>
            {performance && <>{periodControl}<PerformanceSummary portfolios={performance} reports={reports} period={period} returns={annual}/></>}
          </div>
          <details className="mt-3 max-w-prose text-sm text-slate-400">
            <summary className="cursor-pointer text-cyan-200">Как считается доходность</summary>
            <p className="mt-2">Учтено позиций {annual.covered} из {annual.eligible}.
              {annual.incomplete > 0 && <> Неполный прогноз выплат у {annual.incomplete}.</>}</p>
            {annual.firstValuation && annual.lastValuation ? <>
              <p className="mt-2">Оценки позиций на {displayDay(annual.firstValuation)}{annual.lastValuation!==annual.firstValuation && " — "+displayDay(annual.lastValuation)}.</p>
              <p>Выплаты учтённых позиций за текущий год · получено {formatRub(annual.received)}, ожидается {formatRub(annual.expected)} по известному календарю и ручным планам.</p>
            </> : <p className="mt-2">Нужны датированные покупки и текущая оценка. Для ручной позиции укажи вложения в истории её стоимости.</p>}
            <p className="mt-2">Прогнозная XIRR открытой позиции рассчитана в рублях с покупки по 31 декабря. Включены все подтверждённые покупки, продажи, расходы и выплаты за историю позиции, затем ожидаемые платежи до конца года. Стоимость оставшихся бумаг учитывается один раз на 31 декабря.</p>
            <p className="mt-2">Для прогноза цена после каждой выплаты и курс валюты остаются на уровне текущей оценки. Если до конца года наступает известное погашение, в расчёт входит возврат номинала, а конечная стоимость равна нулю. Неполный календарь исключает позицию из медианы.</p>
            <p className="mt-2">Личная фактическая годовая ставка счёта привязана к выбранному периоду и включает только денежные потоки между владельцем и счётом. Медиана показывает типичную прогнозную ставку отдельной открытой позиции.</p>
          </details>
          {breakdown}
            <div className="mt-4">
              <PurchasePlanWidget
                categories={categories}
                onOpen={() => setPurchasePlanOpen(true)}
              />
            </div>
        </div>
        <div className="min-w-0 w-full lg:border-l lg:border-slate-800/80 lg:pl-8">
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
