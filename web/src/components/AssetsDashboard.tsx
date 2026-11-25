import { portfolioBook, bookAllocation } from "./assets/portfolioBook";
import { resolveBalances, useBalances } from "./assets/BankBalances";
import { AccountsOverview } from "./assets/AccountsOverview";
import { useMemo, useState } from "react";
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
  const {valued,linked,total,separate,pending}=useMemo(()=>resolveBalances(bank.items,portfolio.categories,bank.confirmed),[bank.items,portfolio.categories,bank.confirmed]);
  const allocation = useMemo(() => portfolioBook(valued.filter(c=>!pending.some(p=>p.id===c.id) || c.items.length), linked, separate), [valued, linked, separate, pending]);
  const assetTypes = useMemo(() => bookAllocation(allocation), [allocation]);
  const accounts=<AccountsOverview sources={bank.items} status={bank.status} />;
  const isEmpty =
    showEmpty || (portfolio.netWorthRub <= 0 && portfolio.categories.length === 0 && !bank.items.length);

  if (isEmpty) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-10">
        <DashboardHeader
          netWorthRub={0} sources={bank.items} refreshGoals={bank.refresh}
          currency={portfolio.currency}
          categories={portfolio.categories}
        />
        {accounts}
        <div className="mt-6">
          <EmptyState onAdd={() => setCategoryModalOpen(true)} />
        </div>
        <AddCategoryModal open={categoryModalOpen} onClose={() => setCategoryModalOpen(false)} />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-10">
      <ScenarioOverlayBanner />
      <DashboardHeader
        netWorthRub={total}
        currency={portfolio.currency}
        sources={bank.items} refreshGoals={bank.refresh}
        categories={allocation}
      />

      {accounts}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-tight">Активы и пассивы</h2>
        <GreenFab variant="pill" label="Добавить портфель" onClick={() => setCategoryModalOpen(true)} />
      </div>
      {bank.items.some(s=>s.origin==="broker") && <p className="mt-2 text-sm text-slate-400">Брокерские позиции обновляются раз в час. Страница проверяет обновления каждую минуту.</p>}
      <div className="mt-4 grid min-w-0 gap-4">
        <AssetAllocationCard categories={assetTypes} netWorthRub={total} />
        {allocation.map(p=><AssetCategoryCard key={p.id} category={p} />)}
      </div>

      <div className="mt-12">
        <AssetDynamicsTable showAssistant={false} portfolioTree
          categories={allocation}
          onSnapshotsApplied={syncFromSnapshotPatch}
          portfolioRevision={portfolioRevision}
          snapshotStorageKey={ASSETS_SNAPSHOT_STORAGE_KEY}
        />
      </div>

      <AddCategoryModal open={categoryModalOpen} onClose={() => setCategoryModalOpen(false)} />
    </main>
  );
}
