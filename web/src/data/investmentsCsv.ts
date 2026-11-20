/** Данные 1:1 из «Активы - Ներդրումների ամփոփում.csv» */

export interface InvestmentCategoryRow {
  type: string;
  amountRub: number;
  portfolioPercent: number;
  summaryProfitability: number;
  yearsProfitabilityPercent: number;
}

export const INVESTMENT_GOALS = [
  "1. 5 млн руб на первоначальный взнос в 30 лет",
  "2. Пассивный доход 70к руб/мес в 35 лет",
] as const;

export const INVESTMENT_CATEGORIES: InvestmentCategoryRow[] = [
  {
    type: "Акции",
    amountRub: 72_169,
    portfolioPercent: 40.99,
    summaryProfitability: 11_153.4,
    yearsProfitabilityPercent: 5.2,
  },
  {
    type: "Облигации",
    amountRub: 73_079.59,
    portfolioPercent: 41.51,
    summaryProfitability: 11_273.11,
    yearsProfitabilityPercent: 15.4,
  },
  {
    type: "Фондовый рынок (прочее)",
    amountRub: 700,
    portfolioPercent: 0.4,
    summaryProfitability: 304.5,
    yearsProfitabilityPercent: 10.9,
  },
  {
    type: "Валюта и вклады",
    amountRub: 30_120,
    portfolioPercent: 17.11,
    summaryProfitability: 6_794,
    yearsProfitabilityPercent: 7.5,
  },
  {
    type: "Криптовалюта",
    amountRub: 0,
    portfolioPercent: 0,
    summaryProfitability: 0,
    yearsProfitabilityPercent: 0,
  },
];

export const PORTFOLIO_TOTAL_RUB = 176_069;
export const PORTFOLIO_TOTAL_PERCENT = 100;
export const PORTFOLIO_TOTAL_PROFITABILITY = 29_525.01;
export const PORTFOLIO_YEARS_PROFITABILITY_PERCENT = 5.59;

export const BROKER_COMMISSION_PERCENT = 0.05;
export const FX_RATES = [
  { pair: "Курс $", rate: 80, note: "нужно вписать актуальный курс" },
  { pair: "Курс CNY", rate: 10.9, note: "" },
  { pair: "Курс Евро", rate: 70, note: "" },
] as const;

export const INVESTMENT_RECOMMENDATIONS_NOTE =
  "We need to increase part of shares and bonds to 80%, buy some currency bonds. They give the most profitability but we have them only 18% of our investments. At start we need 60% stocks and 40% bonds and near to finance goal change to 30 % stocks and 70% bonds";

export const INVESTMENT_RECOMMENDATIONS_BUY = [
  "պարտատոմսեր Брусника 002Р-04 5 шт",
  "պարտատոմսեր ГК самолет БО-П18 5 шт",
  "Газпром капитал выпуск 7 - 5 шт",
  "афк система 001р-30- 10 шт",
  "ИКС 5 - 2 шт",
  "ТМК - 10 шт",
  "Роснефть акции  - 10 шт",
  "Сбер акция - 10 шт",
] as const;

export const DONUT_COLORS: Record<string, string> = {
  Акции: "#22d3ee",
  Облигации: "#4ade80",
  "Фондовый рынок (прочее)": "#a78bfa",
  "Валюта и вклады": "#fbbf24",
  Криптовалюта: "#64748b",
};
