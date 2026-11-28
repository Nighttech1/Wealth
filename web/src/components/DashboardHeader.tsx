import { LastSynchronization } from "./settings/Synchronization";
import { useValuation } from "../context/ValuationContext";
import { useState } from "react";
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
  const {money:formatRub}=useValuation();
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
          <p className="mt-1 text-sm text-slate-400 md:text-base">
            Суммарные активы
          </p>
          <div className="mt-6 flex flex-wrap items-end gap-4">
            <p data-testid="portfolio-total" className="font-mono text-4xl font-semibold text-cyan-400 drop-shadow-[0_0_20px_rgba(34,211,238,0.35)] md:text-5xl">
              {formatRub(netWorthRub)}
            </p>
            {performance && <PerformanceSummary portfolios={performance}/>}
          </div>
          {breakdown}
          {(["vtb","tbank"] as const).some(bank=>!sources.some(s=>s.origin===bank)) && <p className="mt-2 max-w-sm text-xs text-slate-400">Покрытие по банкам указано в разделе счетов.</p>}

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
