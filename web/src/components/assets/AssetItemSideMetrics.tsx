import { useValuation } from "../../context/ValuationContext";
import { useMemo } from "react";
import type { AssetItem } from "../../types/asset";
import { usePortfolio } from "../../context/PortfolioContext";
import { useSettings } from "../../context/SettingsContext";
import { getAssetQuickMetrics } from "../../utils/assetItemQuickMetrics";

interface AssetItemSideMetricsProps {
  item: AssetItem;
}

/** NPV и IRR за текущий год — из сохранённых таблиц актива */
export function AssetItemSideMetrics({ item }: AssetItemSideMetricsProps) {
  const { plain } = useValuation();
  const { assetDetailsRevision } = usePortfolio();
  const { getYearFinancialParams } = useSettings();
  const year = new Date().getFullYear();
  const params = getYearFinancialParams(year);
  const metrics = useMemo(
    () => getAssetQuickMetrics(item, params, year, plain),
    [item, params, year, assetDetailsRevision, plain],
  );

  if (!metrics.hasRealData) {
    return null;
  }

  return (
    <div className="flex flex-col items-end gap-0.5 pt-0.5">
      <p className="text-[9px] leading-tight text-emerald-400/90 whitespace-nowrap">
        NPV {metrics.npvLabel}
      </p>
      <p className="text-[9px] leading-tight text-violet-400/80 whitespace-nowrap">
        IRR {metrics.irrLabel.replace(/%$/, "")}
      </p>
    </div>
  );
}
