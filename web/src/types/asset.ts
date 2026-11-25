import type { LucideIcon } from "lucide-react";

export type AssetCategoryId = string;

export interface AssetItem {
  id: string;
  name: string;
  valueRub: number;
  metric: string;
  assetKind?: string;
  enteredByOwner?: boolean;
  unpriced?: boolean;
  icon: LucideIcon;
}

export interface AssetCategory {
  id: AssetCategoryId;
  title: string;
  totalRub: number;
  observed?: string;
  color: string;
  items: AssetItem[];
}

export interface PortfolioSummary {
  netWorthRub: number;
  changePercent: number;
  currency: string;
  categories: AssetCategory[];
}
