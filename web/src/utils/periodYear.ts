/** Год из подписи периода: «Июн 2026», «Q1 2026», «2026». */
export function parseYearFromPeriod(period: string): number | null {
  const m = period.match(/20\d{2}/);
  return m ? parseInt(m[0]!, 10) : null;
}

export function filterRowsByYear<T extends { period: string }>(rows: T[], year: number): T[] {
  return rows.filter((row) => {
    const y = parseYearFromPeriod(row.period);
    return y === null || y === year;
  });
}
