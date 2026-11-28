export type GoalPeriodGranularity = "month" | "quarter" | "half_year" | "year";

export interface GoalHistoryRow {
  period: string;
  granularity: GoalPeriodGranularity;
  plan: number;
  fact: number;
}

/** @deprecated use GoalHistoryRow */
export interface GoalMonthlyPoint {
  month: string;
  amount: number;
}

export interface FinancialGoal {
  id: string;
  title: string;
  saved: number;
  target: number;
  history: GoalHistoryRow[];
  description?: string;
  brokerPurpose?: "mortgage" | "car";
}

function legacyRows(
  points: { month: string; amount: number }[],
  granularity: GoalPeriodGranularity = "month",
): GoalHistoryRow[] {
  return points.map((p) => ({
    period: p.month,
    granularity,
    plan: p.amount,
    fact: p.amount,
  }));
}

export const mockFinancialGoals: FinancialGoal[] = [
  {
    id: "property",
    title: "Покупка недвижимости",
    saved: 2_400_000,
    target: 5_000_000,
    history: legacyRows([
      { month: "Фев", amount: 85_000 },
      { month: "Мар", amount: 92_000 },
      { month: "Апр", amount: 98_000 },
      { month: "Май", amount: 105_000 },
      { month: "Июн", amount: 112_000 },
      { month: "Июл", amount: 120_000 },
      { month: "Авг", amount: 145_000 },
      { month: "Сен", amount: 168_000 },
      { month: "Окт", amount: 190_000 },
      { month: "Ноя", amount: 210_000 },
      { month: "Дек", amount: 235_000 },
      { month: "Янв", amount: 260_000 },
    ]),
  },
  {
    id: "freedom",
    title: "Фонд свободы",
    saved: 890_000,
    target: 1_500_000,
    history: legacyRows([
      { month: "Фев", amount: 32_000 },
      { month: "Мар", amount: 35_000 },
      { month: "Апр", amount: 38_000 },
      { month: "Май", amount: 40_000 },
      { month: "Июн", amount: 42_000 },
      { month: "Июл", amount: 45_000 },
      { month: "Авг", amount: 52_000 },
      { month: "Сен", amount: 58_000 },
      { month: "Окт", amount: 64_000 },
      { month: "Ноя", amount: 72_000 },
      { month: "Дек", amount: 78_000 },
      { month: "Янв", amount: 85_000 },
    ]),
  },
];

export function defaultPeriodLabel(granularity: GoalPeriodGranularity, index: number): string {
  const baseYear = new Date().getFullYear();
  switch (granularity) {
    case "year":
      return String(baseYear + index);
    case "half_year": {
      const half = index % 2 === 0 ? 1 : 2;
      const y = baseYear + Math.floor(index / 2);
      return `H${half} ${y}`;
    }
    case "quarter": {
      const q = (index % 4) + 1;
      const y = baseYear + Math.floor(index / 4);
      return `Q${q} ${y}`;
    }
    default: {
      const months = [
        "Янв", "Фев", "Мар", "Апр", "Май", "Июн",
        "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек",
      ];
      const y = baseYear + Math.floor(index / 12);
      return `${months[index % 12]} ${y}`;
    }
  }
}

export function emptyHistoryRow(
  granularity: GoalPeriodGranularity,
  index: number,
): GoalHistoryRow {
  return {
    period: defaultPeriodLabel(granularity, index),
    granularity,
    plan: 0,
    fact: 0,
  };
}
