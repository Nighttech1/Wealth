import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { GoalHistoryRow, GoalPeriodGranularity } from "../../data/mockFinancialGoals";
import type { AssetCategory } from "../../types/asset";
import type { PortfolioValueRow } from "../../types/assetPortfolio";
import type { PlannedPurchaseAsset } from "../../utils/purchasePlan";
import {
  applyWidgetValueToPortfolioRows,
  valueRubFromPortfolioRows,
} from "../../utils/portfolioSync";
import { toggleYearInSet } from "../../utils/yearRowGroups";
import { deleteAssetDetail, loadAssetDetail, saveAssetDetail } from "../../utils/assetDetailStore";
import { normalizePortfolioRowsFromStorage } from "../../utils/portfolioGranularity";
import { markUserDataInitialized } from "../../services/appBackup";
import { DragScrollArea } from "../ui/DragScrollArea";
import { PlanFactTable } from "./PlanFactTable";
import { PortfolioValueTable } from "./PortfolioValueTable";
import { AssetAiAssistant } from "./AssetAiAssistant";

interface PlannedAssetDetailModalProps {
  asset: PlannedPurchaseAsset | null;
  category: AssetCategory | null;
  onClose: () => void;
  onAssetChange: (next: PlannedPurchaseAsset) => void;
  onDetailsSaved?: () => void;
}

export function PlannedAssetDetailModal({
  asset,
  category,
  onClose,
  onAssetChange,
  onDetailsSaved,
}: PlannedAssetDetailModalProps) {
  const [valueRows, setValueRows] = useState<PortfolioValueRow[]>([]);
  const [canonicalValueRows, setCanonicalValueRows] = useState<PortfolioValueRow[]>([]);
  const [profitRows, setProfitRows] = useState<GoalHistoryRow[]>([]);
  const [valueGran, setValueGran] = useState<GoalPeriodGranularity>("month");
  const [profitGran, setProfitGran] = useState<GoalPeriodGranularity>("month");
  const [expandedYears, setExpandedYears] = useState<Set<number>>(() => new Set());

  const toggleYear = (year: number) => {
    setExpandedYears((prev) => toggleYearInSet(prev, year));
  };

  useEffect(() => {
    if (!asset) return;
    const stored = loadAssetDetail(asset.id);
    const baseValues = stored?.valueRows?.length ? stored.valueRows : [];
    const baseProfit = stored?.profitRows?.length ? stored.profitRows : [];
    if (baseValues.length) {
      const widgetAdjusted = applyWidgetValueToPortfolioRows(baseValues, asset.costRub);
      const normalized = normalizePortfolioRowsFromStorage(
        widgetAdjusted,
        stored?.valueDisplayGranularity,
      );
      setCanonicalValueRows(normalized.canonicalMonthlyRows);
      setValueRows(normalized.displayRows);
      setValueGran(normalized.displayGranularity);
    } else {
      setCanonicalValueRows([]);
      setValueRows([]);
      setValueGran("month");
    }
    setProfitRows(baseProfit);
    setProfitGran("month");
    setExpandedYears(new Set());
  }, [asset?.id]);

  useEffect(() => {
    if (!asset?.id) return;
    if (valueRows.length === 0 && canonicalValueRows.length === 0 && profitRows.length === 0) {
      return;
    }
    saveAssetDetail(asset.id, {
      valueRows: canonicalValueRows.length > 0 ? canonicalValueRows : valueRows,
      profitRows,
      valueDisplayGranularity: valueGran,
    });
    markUserDataInitialized();
    onDetailsSaved?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onDetailsSaved стабилен по смыслу
  }, [asset?.id, valueRows, canonicalValueRows, valueGran, profitRows]);

  useEffect(() => {
    if (!asset) return;
    setCanonicalValueRows((prev) => applyWidgetValueToPortfolioRows(prev, asset.costRub));
    setValueRows((prev) => applyWidgetValueToPortfolioRows(prev, asset.costRub));
  }, [asset?.id, asset?.costRub]);

  const syncWidgetValue = (rows: PortfolioValueRow[]) => {
    if (!asset) return;
    const valueRub = valueRubFromPortfolioRows(rows);
    if (valueRub !== null && valueRub !== asset.costRub) {
      onAssetChange({ ...asset, costRub: valueRub });
    }
  };

  const assetName = useMemo(() => asset?.name.trim() || "Новый актив", [asset?.name]);

  if (!asset || !category) return null;

  const modal = (
    <div className="fixed inset-0 z-[10001] flex items-center justify-center p-3 sm:p-4" role="dialog" aria-modal>
      <button type="button" className="absolute inset-0 bg-black/75 backdrop-blur-md" onClick={onClose} />
      <div className="glass-card relative z-10 flex max-h-[92vh] w-full max-w-[min(96vw,72rem)] flex-col overflow-hidden shadow-glow">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3 sm:px-6">
          <div className="min-w-0 pr-4">
            <p className="text-xs text-slate-500">
              План закупки · {category.title}
            </p>
            <h2 className="truncate text-xl font-bold text-white sm:text-2xl">{assetName}</h2>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-lg p-2 text-slate-500 hover:text-cyan-400">
            <X className="h-5 w-5" />
          </button>
        </div>

        <DragScrollArea axis="y" className="min-h-0 flex-1 p-4 sm:p-6">
          <div className="space-y-8">
            <AssetAiAssistant
              assetName={assetName}
              valueRows={valueRows}
              profitRows={profitRows}
              onValueRowsChange={(rows) => {
                setValueRows(rows);
                setCanonicalValueRows(rows);
                syncWidgetValue(rows);
              }}
              onProfitRowsChange={setProfitRows}
            />
            <PortfolioValueTable
              title="Стоимость в портфеле"
              rows={valueRows}
              granularity={valueGran}
              canonicalMonthlyRows={canonicalValueRows}
              onRowsChange={(rows) => {
                setValueRows(rows);
                syncWidgetValue(rows);
              }}
              onCanonicalMonthlyRowsChange={setCanonicalValueRows}
              onGranularityChange={setValueGran}
              expandedYears={expandedYears}
              onToggleYear={toggleYear}
            />
            <PlanFactTable
              title="Генерация прибыли"
              rows={profitRows}
              granularity={profitGran}
              onRowsChange={setProfitRows}
              onGranularityChange={setProfitGran}
              lockPeriod
              expandedYears={expandedYears}
              onToggleYear={toggleYear}
            />
            <p className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-4 py-3 text-xs text-slate-500">
              Финансовые показатели рассчитываются автоматически: из стоимости в портфеле
              вычитаются прирост и пополнения, затем на основе скорректированной стоимости и прибыли
              считаются NPV, рентабельность, IRR, окупаемость, MOIC и CAGR — как у обычного актива.
            </p>
          </div>
        </DragScrollArea>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}

export function clearPlannedAssetDetail(assetId: string): void {
  deleteAssetDetail(assetId);
}
