import { useState } from "react";
import { usePortfolio } from "../context/PortfolioContext";
import { GRID_GAP_PX, GRID_ROW_HEIGHT_PX } from "../types/widgetLayout";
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

  const isEmpty =
    showEmpty || (portfolio.netWorthRub <= 0 && portfolio.categories.length === 0);

  if (isEmpty) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-10">
        <DashboardHeader
          netWorthRub={0}
          currency={portfolio.currency}
          categories={portfolio.categories}
        />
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
        netWorthRub={portfolio.netWorthRub}
        currency={portfolio.currency}
        categories={portfolio.categories}
      />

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
          gridAutoRows: `${GRID_ROW_HEIGHT_PX}px`,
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
                  categories={visibleCategories}
                  netWorthRub={portfolio.netWorthRub}
                  widgetId={widgetId}
                />
              </DraggableWidgetShell>
            );
          }
          const catId = widgetId.replace("category-", "");
          const category = portfolio.categories.find((c) => c.id === catId);
          if (!category || !visibleCategories.some((c) => c.id === catId)) return null;
          return (
            <DraggableWidgetShell
              key={widgetId}
              widgetId={widgetId}
              index={index}
              className={`min-h-0 ${gridClass}`}
            >
              <AssetCategoryCard category={category} widgetId={widgetId} />
            </DraggableWidgetShell>
          );
        })}
      </div>

      <div className="mt-12">
        <AssetDynamicsTable
          categories={portfolio.categories}
          onSnapshotsApplied={syncFromSnapshotPatch}
          portfolioRevision={portfolioRevision}
          snapshotStorageKey={ASSETS_SNAPSHOT_STORAGE_KEY}
        />
      </div>

      <AddCategoryModal open={categoryModalOpen} onClose={() => setCategoryModalOpen(false)} />
    </main>
  );
}
