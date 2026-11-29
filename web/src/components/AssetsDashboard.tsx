import { portfolioBook, bookAllocation } from "./assets/portfolioBook";
import { resolveBalances, useBalances } from "./assets/BankBalances";
import { AccountsOverview } from "./assets/AccountsOverview";
import { useMemo, useState } from "react";
import { useValuation } from "../context/ValuationContext";
import { usePortfolio } from "../context/PortfolioContext";
import { AssetAllocationCard } from "./AssetAllocationCard";
import { AssetCategoryCard } from "./AssetCategoryCard";
import { AssetDynamicsTable } from "./assets/AssetDynamicsTable";
import { ASSETS_SNAPSHOT_STORAGE_KEY } from "../utils/assetDynamicsSnapshots";
import { AddCategoryModal } from "./assets/AddCategoryModal";
import { DashboardHeader } from "./DashboardHeader";
import { EmptyState } from "./EmptyState";
import { GreenFab } from "./ui/GreenFab";
import { ScenarioOverlayBanner } from "./scenarios/ScenarioOverlayBanner";

interface AssetsDashboardProps {
  showEmpty?: boolean;
}

export function AssetsDashboard({ showEmpty = false }: AssetsDashboardProps) {
  const {
    portfolio,
    syncFromSnapshotPatch,
    portfolioRevision,
  } = usePortfolio();
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const bank=useBalances();
  const { rates, currency } = useValuation();
  const {valued,linked,total,separate,pending}=useMemo(()=>resolveBalances(bank.items,portfolio.categories,bank.confirmed),[bank.items,portfolio.categories,bank.confirmed]);
  const allocation = useMemo(() => portfolioBook(valued.filter(c=>!pending.some(p=>p.id===c.id) || c.items.length), linked, separate, rates, currency), [valued, linked, separate, pending, rates, currency]);
  const assetTypes = useMemo(() => bookAllocation(allocation), [allocation]);
  const isEmpty =
    showEmpty || (portfolio.netWorthRub <= 0 && portfolio.categories.length === 0 && !bank.items.length);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-10">
      {!isEmpty && <ScenarioOverlayBanner />}
      <DashboardHeader
        netWorthRub={isEmpty ? 0 : total}
        currency={portfolio.currency}
        sources={bank.items} refreshGoals={bank.refresh}
        categories={isEmpty ? portfolio.categories : allocation}
        performance={isEmpty ? undefined : allocation}
      />

      <AccountsOverview sources={bank.items} status={bank.status} />
      {isEmpty ? (
        <div className="mt-6">
          <EmptyState onAdd={() => setCategoryModalOpen(true)} />
        </div>
      ) : (
        <>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold tracking-tight">Активы и пассивы</h2>
            <GreenFab variant="pill" label="Добавить портфель" onClick={() => setCategoryModalOpen(true)} />
          </div>
          <div className="mt-4 grid min-w-0 gap-4">
            <AssetAllocationCard portfolios={allocation} categories={assetTypes} netWorthRub={total} />
            <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">{allocation.map(p=><AssetCategoryCard key={p.id} category={p} />)}</div>
          </div>

          <div className="mt-12">
            <AssetDynamicsTable showAssistant={false} portfolioTree
              categories={allocation}
              onSnapshotsApplied={syncFromSnapshotPatch}
              portfolioRevision={portfolioRevision}
              snapshotStorageKey={ASSETS_SNAPSHOT_STORAGE_KEY}
            />
          </div>
        </>
      )}

      <AddCategoryModal open={categoryModalOpen} onClose={() => setCategoryModalOpen(false)} />
    </main>
  );
}
