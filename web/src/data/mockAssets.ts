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
} from "lucide-react";
import type { PortfolioSummary } from "../types/asset";

export const mockPortfolio: PortfolioSummary = {
  netWorthRub: 507_000,
  changePercent: 4.8,
  currency: "RUB",
  categories: [
    {
      id: "liquidity",
      title: "Ликвидность",
      totalRub: 128_500,
      color: "#22d3ee",
      items: [
        { id: "cash", name: "Наличные", valueRub: 45_000, metric: "Доступно 100%", icon: Banknote },
        { id: "accounts", name: "Счета", valueRub: 52_500, metric: "+0.2% за месяц", icon: Landmark },
        { id: "deposit", name: "Вклад", valueRub: 21_000, metric: "Ставка 14.5%", icon: PiggyBank },
        { id: "fx", name: "Валютная подушка", valueRub: 10_000, metric: "USD / EUR", icon: Coins },
      ],
    },
    {
      id: "investments",
      title: "Инвестиции",
      totalRub: 186_200,
      color: "#4ade80",
      items: [
        { id: "iis", name: "ИИС", valueRub: 92_000, metric: "+12.5% IRR", icon: Briefcase },
        { id: "index", name: "Индексный портфель", valueRub: 94_200, metric: "+9.1% YTD", icon: LineChart },
      ],
    },
    {
      id: "real_estate",
      title: "Недвижимость и фонды",
      totalRub: 98_800,
      color: "#a78bfa",
      items: [
        { id: "reits", name: "REITs", valueRub: 54_300, metric: "Net Yield 8.2%", icon: Building2 },
        { id: "zpif", name: "ЗПИФ", valueRub: 44_500, metric: "IRR 11.4%", icon: TrendingUp },
      ],
    },
    {
      id: "transport",
      title: "Бизнес и транспорт",
      totalRub: 62_500,
      color: "#fbbf24",
      items: [
        { id: "car", name: "Машина", valueRub: 28_500, metric: "ROA 6.1%", icon: Car },
        { id: "yacht", name: "Яхта", valueRub: 34_000, metric: "Charter yield 9%", icon: Ship },
      ],
    },
    {
      id: "alternative",
      title: "Альтернативные",
      totalRub: 31_000,
      color: "#f472b6",
      items: [
        { id: "crowd", name: "Краудлендинг", valueRub: 18_000, metric: "+15% IRR", icon: Waves },
        { id: "case1", name: 'Проект "Кейс 1"', valueRub: 13_000, metric: "Стадия: актив", icon: Wallet },
      ],
    },
  ],
};

/** Пустое портфолио для демо Empty State (переключите в App.tsx) */
export const emptyPortfolio: PortfolioSummary = {
  netWorthRub: 0,
  changePercent: 0,
  currency: "RUB",
  categories: [],
};
