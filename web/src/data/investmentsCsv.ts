/** Синтетический портфель для демонстрационного интерфейса. */

export interface InvestmentCategoryRow {
  type: string;
  amountRub: number;
  portfolioPercent: number;
  summaryProfitability: number;
  yearsProfitabilityPercent: number;
}

export const INVESTMENT_GOALS = ["Учебная цель"] as const;

export const INVESTMENT_CATEGORIES: InvestmentCategoryRow[] = [
  {
    type: "Акции",
    amountRub: 1000,
    portfolioPercent: 20,
    summaryProfitability: 10,
    yearsProfitabilityPercent: 1,
  },
  {
    type: "Облигации",
    amountRub: 2000,
    portfolioPercent: 40,
    summaryProfitability: 20,
    yearsProfitabilityPercent: 1,
  },
  {
    type: "Фондовый рынок (прочее)",
    amountRub: 1000,
    portfolioPercent: 20,
    summaryProfitability: 10,
    yearsProfitabilityPercent: 1,
  },
  {
    type: "Валюта и вклады",
    amountRub: 1000,
    portfolioPercent: 20,
    summaryProfitability: 10,
    yearsProfitabilityPercent: 1,
  },
  {
    type: "Криптовалюта",
    amountRub: 0,
    portfolioPercent: 0,
    summaryProfitability: 0,
    yearsProfitabilityPercent: 0,
  },
];

export const PORTFOLIO_TOTAL_RUB = 5000;
export const PORTFOLIO_TOTAL_PERCENT = 100;
export const PORTFOLIO_TOTAL_PROFITABILITY = 50;
export const PORTFOLIO_YEARS_PROFITABILITY_PERCENT = 1;

export const BROKER_COMMISSION_PERCENT = 0.05;
export const FX_RATES = [
  { pair: "Курс $", rate: 80, note: "нужно вписать актуальный курс" },
  { pair: "Курс CNY", rate: 10.9, note: "" },
  { pair: "Курс Евро", rate: 70, note: "" },
] as const;

export const INVESTMENT_RECOMMENDATIONS_NOTE = "Демонстрационный пример";
export const INVESTMENT_RECOMMENDATIONS_BUY: readonly string[] = [];

export const DONUT_COLORS: Record<string, string> = {
  Акции: "#22d3ee",
  Облигации: "#4ade80",
  "Фондовый рынок (прочее)": "#a78bfa",
  "Валюта и вклады": "#fbbf24",
  Криптовалюта: "#64748b",
};
