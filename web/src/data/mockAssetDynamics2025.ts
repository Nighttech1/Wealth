export const MONTH_COLUMNS = [
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
  "Январь",
] as const;

export type MonthKey = (typeof MONTH_COLUMNS)[number];

export interface AssetDynamicsRow {
  id: string;
  label: string;
  months: Partial<Record<MonthKey, number | null>>;
  note?: string;
  isTotal?: boolean;
  isInvestIncome?: boolean;
}

/** Мок: заполнены июль–декабрь, ранние месяцы — пусто (null → «—») */
export const assetDynamicsRows: AssetDynamicsRow[] = [
  {
    id: "account",
    label: "Счет",
    months: {
      Июль: 48_200,
      Август: 49_800,
      Сентябрь: 50_500,
      Октябрь: 51_200,
      Ноябрь: 52_100,
      Декабрь: 52_500,
      Январь: 52_500,
    },
    note: "Т-Банк",
  },
  {
    id: "cash",
    label: "Наличные",
    months: {
      Июль: 38_000,
      Август: 40_000,
      Сентябрь: 42_000,
      Октябрь: 43_500,
      Ноябрь: 44_500,
      Декабрь: 45_000,
      Январь: 45_000,
    },
  },
  {
    id: "deposit",
    label: "Вклад",
    months: {
      Июль: 18_000,
      Август: 19_000,
      Сентябрь: 19_500,
      Октябрь: 20_000,
      Ноябрь: 20_500,
      Декабрь: 21_000,
      Январь: 21_000,
    },
    note: "14.5%",
  },
  {
    id: "fx",
    label: "Подушка валюта",
    months: {
      Июль: 8_000,
      Август: 8_500,
      Сентябрь: 9_000,
      Октябрь: 9_500,
      Ноябрь: 9_800,
      Декабрь: 10_000,
      Январь: 10_000,
    },
    note: "USD/EUR",
  },
  {
    id: "index",
    label: "Индексный",
    months: {
      Июль: 72_000,
      Август: 78_000,
      Сентябрь: 82_000,
      Октябрь: 86_000,
      Ноябрь: 90_000,
      Декабрь: 92_000,
      Январь: 94_200,
    },
    note: "FXUS",
  },
  {
    id: "iis",
    label: "ИИС",
    months: {
      Июль: 68_000,
      Август: 74_000,
      Сентябрь: 78_000,
      Октябрь: 82_000,
      Ноябрь: 88_000,
      Декабрь: 90_000,
      Январь: 92_000,
    },
  },
  {
    id: "reits",
    label: "REITs",
    months: {
      Июль: 42_000,
      Август: 44_000,
      Сентябрь: 46_000,
      Октябрь: 48_000,
      Ноябрь: 51_000,
      Декабрь: 53_000,
      Январь: 54_300,
    },
  },
  {
    id: "crowd",
    label: "Краудлендинг",
    months: {
      Июль: 12_000,
      Август: 13_500,
      Сентябрь: 14_000,
      Октябрь: 15_000,
      Ноябрь: 16_500,
      Декабрь: 17_500,
      Январь: 18_000,
    },
  },
  {
    id: "case1",
    label: 'Проект "Кейс 1"',
    months: {
      Июль: 8_000,
      Август: 9_000,
      Сентябрь: 10_000,
      Октябрь: 11_000,
      Ноябрь: 12_000,
      Декабрь: 12_500,
      Январь: 13_000,
    },
  },
  {
    id: "car",
    label: "Машина",
    months: {
      Июль: 24_000,
      Август: 25_000,
      Сентябрь: 26_000,
      Октябрь: 27_000,
      Ноябрь: 28_000,
      Декабрь: 28_500,
      Январь: 28_500,
    },
    note: "лизинг",
  },
  {
    id: "yacht",
    label: "Яхта",
    months: {
      Июль: 28_000,
      Август: 29_500,
      Сентябрь: 30_500,
      Октябрь: 31_500,
      Ноябрь: 33_000,
      Декабрь: 34_000,
      Январь: 34_000,
    },
  },
];

function sumMonth(month: MonthKey, rows: AssetDynamicsRow[]): number {
  return rows.reduce((s, r) => {
    const v = r.months[month];
    return s + (typeof v === "number" ? v : 0);
  }, 0);
}

export function buildTotalsRows(dataRows: AssetDynamicsRow[]): AssetDynamicsRow[] {
  const totals: Partial<Record<MonthKey, number>> = {};
  for (const m of MONTH_COLUMNS) {
    totals[m] = sumMonth(m, dataRows);
  }
  return [
    {
      id: "total",
      label: "Итого",
      months: totals,
      isTotal: true,
    },
    {
      id: "invest-income",
      label: "Инвест доход",
      months: {
        Июль: 18_400,
        Август: 19_200,
        Сентябрь: 20_100,
        Октябрь: 21_300,
        Ноябрь: 22_800,
        Декабрь: 24_500,
        Январь: 26_200,
      },
      isInvestIncome: true,
      note: "купон/див",
    },
  ];
}

export const assetDynamicsTableRows = [
  ...assetDynamicsRows,
  ...buildTotalsRows(assetDynamicsRows),
];
