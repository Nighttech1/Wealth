const MONTH_PATTERNS: [RegExp, number][] = [
  [/янв|jan/i, 0],
  [/фев|feb/i, 1],
  [/мар|mar/i, 2],
  [/апр|apr/i, 3],
  [/ма[йя]|may/i, 4],
  [/июн|jun/i, 5],
  [/июл|jul/i, 6],
  [/авг|aug/i, 7],
  [/сен|sep/i, 8],
  [/окт|oct/i, 9],
  [/ноя|nov/i, 10],
  [/дек|dec/i, 11],
];

export interface PeriodKey {
  month: number;
  year: number | null;
}

export function parsePeriodKey(period: string): PeriodKey | null {
  const lower = period.toLowerCase();
  const yearMatch = period.match(/(20\d{2})/);
  const year = yearMatch ? parseInt(yearMatch[1]!, 10) : null;
  for (const [re, month] of MONTH_PATTERNS) {
    if (re.test(lower)) return { month, year };
  }
  return null;
}

export function periodsMatch(a: string, b: string): boolean {
  const pa = parsePeriodKey(a);
  const pb = parsePeriodKey(b);
  if (!pa || !pb) return a.trim().toLowerCase() === b.trim().toLowerCase();
  if (pa.month !== pb.month) return false;
  if (pa.year !== null && pb.year !== null) return pa.year === pb.year;
  return true;
}
