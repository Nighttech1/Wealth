import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { FinancialGoalsBlock } from "./assets/FinancialGoalsBlock";
import { PurchasePlanModal, PurchasePlanWidget } from "./assets/PurchasePlanModal";
import { netWorthSeries } from "../data/metricSeries";
import { usePointChange } from "../hooks/useMetricChange";
import type { AssetCategory } from "../types/asset";
import { formatRub } from "../utils/format";
import { PercentChange } from "./PercentChange";

interface DashboardHeaderProps {
  netWorthRub: number;
  currency: string;
  categories?: AssetCategory[];
}

export function DashboardHeader({ netWorthRub, currency, categories = [] }: DashboardHeaderProps) {
  const netWorthChange = usePointChange(netWorthSeries);
  const [purchasePlanOpen, setPurchasePlanOpen] = useState(false);

  return (
    <header className="glass-card relative overflow-visible p-6 md:p-8 shadow-glow">
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl bg-gradient-to-br from-cyan-500/10 via-transparent to-transparent"
        aria-hidden
      />
      <div className="relative flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-slate-500">
            Wealth Symmetry
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-white md:text-4xl">
            АКТИВЫ
          </h1>
          <p className="mt-1 text-sm text-slate-400 md:text-base">
            Суммарная стоимость портфеля
          </p>
          <div className="mt-6 flex flex-wrap items-end gap-4">
            <p className="font-mono text-4xl font-semibold text-cyan-400 drop-shadow-[0_0_20px_rgba(34,211,238,0.35)] md:text-5xl">
              {formatRub(netWorthRub)}
            </p>
            {netWorthRub > 0 && (
              <div className="mb-1 flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
                <PercentChange value={netWorthChange} className="text-sm" />
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-slate-500">
                  <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
                  {currency}
                </span>
              </div>
            )}
          </div>
          {categories.length > 0 && (
            <div className="mt-4">
              <PurchasePlanWidget
                categories={categories}
                onOpen={() => setPurchasePlanOpen(true)}
              />
            </div>
          )}
        </div>
        <div className="w-full shrink-0 lg:min-w-[min(100%,42rem)] lg:max-w-3xl lg:border-l lg:border-slate-800/80 lg:pl-8">
          <FinancialGoalsBlock />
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
