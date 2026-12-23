/** Месячные ряды для расчёта +/- % по настройкам лага */

function generateSeries(endValue: number, months: number, monthlyDrift: number): number[] {
  const series: number[] = [endValue];
  let v = endValue;
  for (let i = 1; i < months; i++) {
    v = Math.round(v / (1 + monthlyDrift + (i % 5 === 0 ? 0.004 : 0)));
    series.unshift(v);
  }
  return series;
}

const MONTHS = 60;

export const netWorthSeries = generateSeries(8000, MONTHS, 0.004);
export const portfolioValueSeries = generateSeries(5000, MONTHS, 0.0035);
export const portfolioProfitSeries = generateSeries(50, MONTHS, 0.005);

export const categorySeries: Record<string, number[]> = {
  liquidity: generateSeries(1000, MONTHS, 0.002),
  investments: generateSeries(2000, MONTHS, 0.006),
  realty: generateSeries(1000, MONTHS, 0.001),
  business: generateSeries(1500, MONTHS, 0.008),
  alternative: generateSeries(2500, MONTHS, 0.01),
};

export const investmentCategorySeries: Record<string, number[]> = {
  Акции: generateSeries(1000, MONTHS, 0.006),
  Облигации: generateSeries(2000, MONTHS, 0.004),
  "Фондовый рынок (прочее)": generateSeries(1000, MONTHS, 0.02),
  "Валюта и вклады": generateSeries(1000, MONTHS, 0.002),
};
