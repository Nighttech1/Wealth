import type { LucideIcon } from "lucide-react";

export type AssetCategoryId = string;

export interface AssetItem {
  id: string;
  name: string;
  valueRub: number;
  metric: string;
  assetKind?: string;
  icon: LucideIcon;
}

export interface AssetCategory {
  id: AssetCategoryId;
  title: string;
  totalRub: number;
  color: string;
  items: AssetItem[];
}

export interface PortfolioSummary {
  netWorthRub: number;
  changePercent: number;
  currency: string;
  categories: AssetCategory[];
}
