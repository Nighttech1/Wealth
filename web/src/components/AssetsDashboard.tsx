import { resolveBalances, useBalances } from "./assets/BankBalances";
import { CapitalBreakdown } from "./assets/CapitalBreakdown";
import { AccountsOverview } from "./assets/AccountsOverview";
import { allocationByAssetType } from "./assets/allocationByAssetType";
import { automaticCategories } from "./assets/AutomaticCategories";
import { useMemo, useState } from "react";
import { usePortfolio } from "../context/PortfolioContext";
import { GRID_GAP_PX } from "../types/widgetLayout";
import { widgetGridClassName } from "../utils/widgetLayout";
import { AssetAllocationCard } from "./AssetAllocationCard";
import { AssetCategoryCard } from "./AssetCategoryCard";
import { AssetDynamicsTable } from "./assets/AssetDynamicsTable";
import { ASSETS_SNAPSHOT_STORAGE_KEY } from "../utils/assetDynamicsSnapshots";
import { AddCategoryModal } from "./assets/AddCategoryModal";
import { DraggableWidgetShell } from "./assets/DraggableWidgetShell";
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
    orderedWidgetIds,
    visibleCategories,
    layoutEditMode,
    syncFromSnapshotPatch,
    portfolioRevision,
    getWidgetLayout,
  } = usePortfolio();
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const bank=useBalances();
  const {valued,linked,total,separate,pending}=useMemo(()=>resolveBalances(bank.items,portfolio.categories,bank.confirmed),[bank.items,portfolio.categories,bank.confirmed]);
  const automatic = useMemo(() => automaticCategories(separate), [separate]);
  const allocation = useMemo(() => [...valued, ...automatic], [valued, automatic]);
  const assetTypes = useMemo(() => allocationByAssetType(valued, linked, separate), [valued, linked, separate]);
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
        breakdown={<CapitalBreakdown valued={valued} linked={linked} separate={separate} pending={pending} />}
        netWorthRub={total}
        currency={portfolio.currency}
        sources={bank.items} refreshGoals={bank.refresh}
        categories={allocation}
      />

      {accounts}
      {layoutEditMode && (
        <p className="mt-4 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-center text-xs text-cyan-300">
          Режим перестановки: перетащите виджеты мышью в нужный порядок
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        <GreenFab
          variant="pill"
          label="добавить категорию активов"
          onClick={() => setCategoryModalOpen(true)}
        />
      </div>

      <div
        className="mt-4 grid grid-cols-6 items-stretch"
        style={{
          gap: `${GRID_GAP_PX}px`,
          gridAutoRows: `minmax(min-content, auto)`,
        }}
      >
        {orderedWidgetIds.map((widgetId, index) => {
          const layout = getWidgetLayout(widgetId);
          const gridClass = widgetGridClassName(layout);

          if (widgetId === "allocation") {
            return (
              <DraggableWidgetShell
                key={widgetId}
                widgetId={widgetId}
                index={index}
                className={`min-h-0 ${gridClass}`}
              >
                <AssetAllocationCard
                  categories={assetTypes}
                  netWorthRub={total}
                  widgetId={widgetId}
                />
              </DraggableWidgetShell>
            );
          }
          const catId = widgetId.replace("category-", "");
          const category = valued.find((c) => c.id === catId);
          if (!category || !visibleCategories.some((c) => c.id === catId)) return null;
          return (
            <DraggableWidgetShell
              key={widgetId}
              widgetId={widgetId}
              index={index}
              className={`min-h-0 ${gridClass}`}
            >
              <AssetCategoryCard linked={linked} category={category} widgetId={widgetId} />
            </DraggableWidgetShell>
          );
        })}
      </div>

      <div className="mt-12">
        <AssetDynamicsTable showAssistant={false}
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
