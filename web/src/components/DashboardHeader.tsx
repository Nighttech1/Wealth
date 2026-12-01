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
