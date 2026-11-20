import type { GoalHistoryRow } from "../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../types/assetPortfolio";

export interface LocalAssetUpdate {
  valueRows?: PortfolioValueRow[];
  profitRows?: GoalHistoryRow[];
}

export interface LocalAssetResult {
  reply: string;
  update?: LocalAssetUpdate;
}

const MONTH_TOKENS: { keys: string[]; index: number }[] = [
  { keys: ["январ", "янв"], index: 0 },
  { keys: ["феврал", "фев"], index: 1 },
  { keys: ["март", "мар"], index: 2 },
  { keys: ["апрел", "апр"], index: 3 },
  { keys: ["май", "мая"], index: 4 },
  { keys: ["июн"], index: 5 },
  { keys: ["июл"], index: 6 },
  { keys: ["август", "авг"], index: 7 },
  { keys: ["сентябр", "сен"], index: 8 },
  { keys: ["октябр", "окт"], index: 9 },
  { keys: ["ноябр", "ноя"], index: 10 },
  { keys: ["декабр", "дек"], index: 11 },
];

const MONTH_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

export function monthIndexFromText(fragment: string): number | null {
  const lower = fragment.toLowerCase();
  for (const { keys, index } of MONTH_TOKENS) {
    if (keys.some((k) => lower.includes(k))) return index;
  }
  return null;
}

export function parseMonthRangeFromText(text: string): { from: number; to: number; year: number } | null {
  const lower = text.toLowerCase();
  const yearMatch = lower.match(/20\d{2}/);
  const year = yearMatch ? parseInt(yearMatch[0]!, 10) : new Date().getFullYear();

  const dashParts = lower.split(/[-–—]/).map((s) => s.trim());
  if (dashParts.length >= 2) {
    const from = monthIndexFromText(dashParts[0]!);
    const to = monthIndexFromText(dashParts[1]!);
    if (from !== null && to !== null) {
      return { from: Math.min(from, to), to: Math.max(from, to), year };
    }
  }

  const indices: number[] = [];
  for (const { keys, index } of MONTH_TOKENS) {
    if (keys.some((k) => lower.includes(k))) indices.push(index);
  }
  const unique = [...new Set(indices)].sort((a, b) => a - b);
  if (unique.length >= 2) {
    return { from: unique[0]!, to: unique[unique.length - 1]!, year };
  }
  return null;
}

export function periodMatchesMonth(period: string, monthIndex: number, year: number): boolean {
  const p = period.toLowerCase();
  return p.includes(MONTH_SHORT[monthIndex]!) && p.includes(String(year));
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function extractYearNumbers(text: string): Set<number> {
  const years = new Set<number>();
  for (const m of text.matchAll(/(20\d{2})\s*года?/gi)) {
    years.add(parseInt(m[1]!, 10));
  }
  for (const m of text.matchAll(/20\d{2}/g)) {
    const y = parseInt(m[0]!, 10);
    if (y >= 2024 && y <= 2036) years.add(y);
  }
  return years;
}

function extractAmountNumbers(text: string): number[] {
  const years = extractYearNumbers(text);
  return [...text.matchAll(/(\d[\d\s]*)/g)]
    .map((m) => parseInt(m[1].replace(/\s/g, ""), 10))
    .filter((n) => !Number.isNaN(n) && n > 0 && !years.has(n));
}

export function tryLocalAssetParse(
  userText: string,
  valueRows: PortfolioValueRow[],
  profitRows: GoalHistoryRow[],
): LocalAssetResult | null {
  const lower = userText.toLowerCase();
  const numbers = extractAmountNumbers(userText);

  const range = parseMonthRangeFromText(userText);
  const amount = numbers[0];

  if (range && amount !== undefined) {
    const targetsProfit =
      lower.includes("прибыл") ||
      lower.includes("доход") ||
      (lower.includes("план") && !lower.includes("стоим") && !lower.includes("пополн"));
    const targetsValue =
      lower.includes("стоим") ||
      lower.includes("портфел") ||
      lower.includes("пополн") ||
      lower.includes("влож");

    if (targetsProfit) {
      const nextProfit = profitRows.map((r) => {
        for (let m = range.from; m <= range.to; m++) {
          if (periodMatchesMonth(r.period, m, range.year)) {
            return { ...r, plan: amount };
          }
        }
        return r;
      });
      const changed = nextProfit.some((r, i) => r.plan !== profitRows[i]?.plan);
      if (changed) {
        return {
          reply: `План прибыли с ${MONTH_SHORT[range.from]} по ${MONTH_SHORT[range.to]} ${range.year}: ${amount.toLocaleString("ru-RU")} ₽ в каждом месяце.`,
          update: { profitRows: nextProfit },
        };
      }
    }

    if (targetsValue) {
      const field = lower.includes("пополн") || lower.includes("влож") ? "contributionPlan" : "plan";
      const nextValue = valueRows.map((r) => {
        for (let m = range.from; m <= range.to; m++) {
          if (periodMatchesMonth(r.period, m, range.year)) {
            return { ...r, [field]: amount };
          }
        }
        return r;
      }) as PortfolioValueRow[];
      const changed = nextValue.some((r, i) => r[field] !== valueRows[i]?.[field]);
      if (changed) {
        const label = field === "contributionPlan" ? "пополнения" : "стоимости";
        return {
          reply: `План ${label} с ${MONTH_SHORT[range.from]} по ${MONTH_SHORT[range.to]} ${range.year}: ${amount.toLocaleString("ru-RU")} ₽.`,
          update: { valueRows: nextValue },
        };
      }
    }
  }

  if (
    lower.includes("май") &&
    (lower.includes("случай") || lower.includes("заполн") || lower.includes("1000") || lower.includes("5000"))
  ) {
    const mayRe = /май/i;
    const nextValue = valueRows.map((r) =>
      mayRe.test(r.period)
        ? { ...r, plan: randomInt(1000, 5000), contributionPlan: randomInt(1000, 5000) }
        : r,
    );
    const nextProfit = profitRows.map((r) =>
      mayRe.test(r.period) ? { ...r, plan: randomInt(1000, 5000) } : r,
    );
    return {
      reply: "Заполнил все ячейки за май случайными значениями от 1 000 до 5 000 ₽.",
      update: { valueRows: nextValue, profitRows: nextProfit },
    };
  }

  const nextValue = [...valueRows];
  const nextProfit = [...profitRows];

  if (numbers.length > 0 && (lower.includes("пополн") || lower.includes("влож"))) {
    const idx = nextValue.length - 1;
    if (idx >= 0) {
      const amount = numbers[0]!;
      const plan = numbers[1] ?? amount;
      nextValue[idx] = {
        ...nextValue[idx]!,
        contributionFact: amount,
        contributionPlan: plan,
      };
      return {
        reply: `Пополнение: ${amount.toLocaleString("ru-RU")} ₽.`,
        update: { valueRows: nextValue, profitRows: nextProfit },
      };
    }
  }

  if (numbers.length > 0 && (lower.includes("стоим") || lower.includes("портфел") || lower.includes("актив"))) {
    const idx = nextValue.length - 1;
    if (idx >= 0) {
      const amount = numbers[0]!;
      const plan = numbers[1] ?? amount;
      nextValue[idx] = { ...nextValue[idx]!, fact: amount, plan };
      return {
        reply: `Стоимость: ${amount.toLocaleString("ru-RU")} ₽.`,
        update: { valueRows: nextValue, profitRows: nextProfit },
      };
    }
  }

  if (numbers.length > 0 && (lower.includes("прибыл") || lower.includes("доход"))) {
    const idx = nextProfit.length - 1;
    if (idx >= 0) {
      const amount = numbers[0]!;
      const plan = numbers[1] ?? amount;
      nextProfit[idx] = { ...nextProfit[idx]!, fact: amount, plan };
      return {
        reply: `Прибыль: ${amount.toLocaleString("ru-RU")} ₽.`,
        update: { valueRows: nextValue, profitRows: nextProfit },
      };
    }
  }

  return null;
}

export function formatAiApiError(status: number, body: string): string {
  const lower = body.toLowerCase();
  if (
    status === 403 &&
    (lower.includes("unsupported_country") || lower.includes("country, region, or territory not supported"))
  ) {
    return (
      "Сервер нейросети отклонил запрос (ошибка 403). Проверьте в Настройки → ИИ: " +
      "сервер Polza AI (https://polza.ai/api/v1) и ключ с polza.ai. " +
      "Простые команды (например «план прибыли январь–июнь по 2000») работают и без облака."
    );
  }
  if (status === 401) {
    return "Неверный API-ключ (401). Проверьте ключ в Настройки → ИИ.";
  }
  return `Ошибка API (${status}): ${body.slice(0, 180)}`;
}
