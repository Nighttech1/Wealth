import {
  Banknote,
  Briefcase,
  Building2,
  Car,
  Coins,
  Landmark,
  LineChart,
  PiggyBank,
  Ship,
  TrendingUp,
  Wallet,
  Waves,
  type LucideIcon,
} from "lucide-react";
import { iconForMarketItem } from "../data/mockMarketPortfolio";

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  liquidity: Banknote,
  investments: Briefcase,
  real_estate: Building2,
  transport: Car,
  alternative: Waves,
};

export const DEFAULT_ITEM_ICON = Wallet;

export const ITEM_ICONS: Record<string, LucideIcon> = {
  cash: Banknote,
  accounts: Landmark,
  deposit: PiggyBank,
  fx: Coins,
  iis: Briefcase,
  index: LineChart,
  reits: Building2,
  zpif: TrendingUp,
  car: Car,
  yacht: Ship,
  crowd: Waves,
  case1: Wallet,
};

export function iconForCategory(id: string): LucideIcon {
  return CATEGORY_ICONS[id] ?? iconForMarketItem(id);
}

export function iconForItem(id: string): LucideIcon {
  return ITEM_ICONS[id] ?? iconForMarketItem(id);
}
