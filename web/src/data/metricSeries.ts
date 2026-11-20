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

export const netWorthSeries = generateSeries(507_000, MONTHS, 0.004);
export const portfolioValueSeries = generateSeries(176_069, MONTHS, 0.0035);
export const portfolioProfitSeries = generateSeries(29_525.01, MONTHS, 0.005);

export const categorySeries: Record<string, number[]> = {
  liquidity: generateSeries(128_500, MONTHS, 0.002),
  investments: generateSeries(186_200, MONTHS, 0.006),
  realty: generateSeries(142_000, MONTHS, 0.001),
  business: generateSeries(38_300, MONTHS, 0.008),
  alternative: generateSeries(12_000, MONTHS, 0.01),
};

export const investmentCategorySeries: Record<string, number[]> = {
  Акции: generateSeries(72_169, MONTHS, 0.006),
  Облигации: generateSeries(73_079.59, MONTHS, 0.004),
  "Фондовый рынок (прочее)": generateSeries(700, MONTHS, 0.02),
  "Валюта и вклады": generateSeries(30_120, MONTHS, 0.002),
};
