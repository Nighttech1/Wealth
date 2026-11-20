/** Структура «Бюджет 2025» по таблице пользователя */

import { buildBudgetGroupSlices } from "../utils/budgetDistribution";

export const BUDGET_MONTHS = [
  "Февраль",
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

export type BudgetMonth = (typeof BUDGET_MONTHS)[number];

export type BudgetRowKind = "section" | "group" | "line" | "meta";

export interface BudgetTableRow {
  id: string;
  kind: BudgetRowKind;
  label: string;
  note?: string;
  indent: number;
  highlight?: boolean;
  /** Индексы совпадают с BUDGET_MONTHS */
  months: (number | null)[];
}

const M = BUDGET_MONTHS.length;
const n = (values: (number | null)[]) => {
  const row = Array<number | null>(M).fill(null);
  const src = values.length === M - 1 ? [null, ...values] : values;
  src.forEach((v, i) => {
    if (i < M) row[i] = v;
  });
  return row;
};

/** Добавляет колонку «Февраль» к сохранённым данным (11 → 12 месяцев) */
export function migrateBudgetMonths(rows: BudgetTableRow[]): BudgetTableRow[] {
  const targetLen = BUDGET_MONTHS.length;
  return rows.map((r) => {
    let months = r.months;
    if (months.length === targetLen - 1) months = [null, ...months];
    else if (months.length !== targetLen) {
      months = Array<number | null>(targetLen)
        .fill(null)
        .map((_, i) => months[i] ?? null);
    }
    return { ...r, months: [...months] };
  });
}

/** Минимальный шаблон: только корневые строки доходов и расходов */
export function createMinimalBudgetTemplate(): BudgetTableRow[] {
  const empty = Array<number | null>(M).fill(null);
  return [
    {
      id: "income",
      kind: "section",
      label: "Եկամուտ (Доход)",
      indent: 0,
      highlight: true,
      months: [...empty],
    },
    {
      id: "expenses",
      kind: "section",
      label: "Ծախսեր (Расходы)",
      indent: 0,
      highlight: true,
      months: [...empty],
    },
  ];
}

/** Полный демо-набор (для тестов и обратной совместимости) */
export const budget2025Rows: BudgetTableRow[] = [
  {
    id: "income",
    kind: "section",
    label: "Եկամուտ (Доход)",
    indent: 0,
    highlight: true,
    months: n([null, null, null, null, 141_000, 141_000, 141_000, null, null, 200_800, null]),
  },
  {
    id: "income-active-gr",
    kind: "group",
    label: "Источники активного дохода",
    indent: 1,
    months: Array(M).fill(null),
  },
  {
    id: "income-gip",
    kind: "line",
    label: "Основная работа ГИП",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "income-hvac",
    kind: "line",
    label: "Проектные подработки ОВиК",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "income-extra",
    kind: "line",
    label: "Дополнительные подработки (заполнить)",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "income-passive-gr",
    kind: "group",
    label: "Источники пассивного дохода",
    indent: 1,
    months: Array(M).fill(null),
  },
  {
    id: "income-iis",
    kind: "line",
    label: "ИИС",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "income-bonds",
    kind: "line",
    label: "Портфель облигаций",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "income-crowd",
    kind: "line",
    label: "Краутлендинг",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "income-reit",
    kind: "line",
    label: "Реиты",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "income-flat",
    kind: "line",
    label: "Квартира",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "expenses",
    kind: "section",
    label: "Ծախսեր (Расходы)",
    indent: 0,
    highlight: true,
    months: n([null, null, null, null, 128_000, 131_500, 139_500, null, null, 149_000, null]),
  },
  {
    id: "invest-gr",
    kind: "group",
    label: "ներդրումները (Инвестиции)",
    note: "Не менее 20к руб/мес",
    indent: 1,
    months: n([null, null, null, null, 20_000, 40_000, 0, null, null, null, null]),
  },
  {
    id: "inv-iis",
    kind: "line",
    label: "ИИС",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "inv-bonds",
    kind: "line",
    label: "Портфель облигаций",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "inv-crowd",
    kind: "line",
    label: "Краутлендинг",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "inv-reit",
    kind: "line",
    label: "Реиты",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "products-gr",
    kind: "group",
    label: "Продукты",
    indent: 1,
    months: n([null, null, null, null, 47_000, 37_500, 37_000, null, null, 80_000, null]),
  },
  {
    id: "food",
    kind: "line",
    label: "Хавчик",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "restaurants",
    kind: "line",
    label: "по ресторанам",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "activities-gr",
    kind: "group",
    label: "Движы",
    indent: 1,
    months: n([null, null, null, null, 10_000, 6_000, 19_500, 23_000, 13_000, 13_000, null]),
  },
  {
    id: "anticafe",
    kind: "line",
    label: "Антикафе",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "dance",
    kind: "line",
    label: "Танцы",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "arm-school",
    kind: "line",
    label: "Арм шк",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "arm-club",
    kind: "line",
    label: "Арм клуб",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "arm-dance",
    kind: "line",
    label: "Арм танцы",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "meetings",
    kind: "line",
    label: "Встречи",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "health-gr",
    kind: "group",
    label: "Health",
    indent: 1,
    months: n([null, null, null, null, 6_000, 2_000, 8_800, 21_000, 4_000, 4_000, null]),
  },
  {
    id: "doctors",
    kind: "line",
    label: "Врачи",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "medicine",
    kind: "line",
    label: "Лекарства",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "gym",
    kind: "line",
    label: "Зал",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "pool",
    kind: "line",
    label: "Бассейн",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "beauty-gr",
    kind: "group",
    label: "Beauty",
    indent: 1,
    months: n([null, null, null, null, 0, 1_000, 7_000, 13_000, 1_000, 1_000, null]),
  },
  {
    id: "clothes",
    kind: "line",
    label: "Одежда",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "perfume",
    kind: "line",
    label: "Парфюм",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "care",
    kind: "line",
    label: "Уход",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "services-gr",
    kind: "group",
    label: "Платные сервисы",
    indent: 1,
    months: n([null, null, null, null, 45_000, 45_000, 67_200, 51_000, 51_000, 51_000, null]),
  },
  {
    id: "tele2",
    kind: "line",
    label: "Теле2",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "telegram",
    kind: "line",
    label: "Телега",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "transport",
    kind: "line",
    label: "Транспорт",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "ai",
    kind: "line",
    label: "Нейросети",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "vpn",
    kind: "line",
    label: "ВПН",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "yandex",
    kind: "line",
    label: "Яндекс",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "donations",
    kind: "line",
    label: "Пожертвования",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "loans",
    kind: "line",
    label: "Кредиты",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "taxes",
    kind: "line",
    label: "Налоги",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "musthave",
    kind: "line",
    label: "МастХев",
    indent: 2,
    months: Array(M).fill(null),
  },
  {
    id: "rent",
    kind: "group",
    label: "Аренда + жкх",
    indent: 1,
    months: n([null, null, null, null, 40_000, 40_000, 40_000, 40_000, 40_000, 40_000, null]),
  },
  {
    id: "environment",
    kind: "group",
    label: "Окружение",
    indent: 1,
    months: n([null, null, null, null, 3_000, 105_000, null, 3_000, 0, 0, null]),
  },
];

const DEC = BUDGET_MONTHS.indexOf("Декабрь");

/** Доступные годы бюджета (фискальный: март — январь) */
export const BUDGET_AVAILABLE_YEARS = [2025, 2026] as const;
export type BudgetYear = (typeof BUDGET_AVAILABLE_YEARS)[number];

/** Бюджет 2026 — та же структура, данные для текущего года */
export const budget2026Rows: BudgetTableRow[] = budget2025Rows.map((row) => ({
  ...row,
  months: row.months.map((v) => (v !== null ? Math.round(v * 1.05) : null)),
}));

export function getBudgetRowsForYear(year: number): BudgetTableRow[] {
  const rows = createMinimalBudgetTemplate();
  if (year === 2026) {
    return migrateBudgetMonths(
      rows.map((r) => ({
        ...r,
        months: r.months.map((v) => (v !== null ? Math.round(v * 1.05) : null)),
      })),
    );
  }
  return migrateBudgetMonths(rows.map((r) => ({ ...r, months: [...r.months] })));
}

export const budgetPlanFact = {
  monthLabel: "Декабрь",
  monthIndex: DEC,
  income: {
    plan: 141_000,
    fact: 200_800,
    slices: [
      { name: "Активный доход", plan: 98_700, fact: 140_560, color: "#22d3ee" },
      { name: "Пассивный доход", plan: 42_300, fact: 60_240, color: "#4ade80" },
    ],
  },
  expense: {
    plan: 135_000,
    fact: 149_000,
    slices: [
      { name: "Инвестиции", plan: 20_000, fact: 20_000, color: "#a78bfa" },
      { name: "Продукты", plan: 40_000, fact: 80_000, color: "#fbbf24" },
      { name: "Движы", plan: 12_000, fact: 13_000, color: "#f472b6" },
      { name: "Health", plan: 8_000, fact: 4_000, color: "#34d399" },
      { name: "Платные сервисы", plan: 45_000, fact: 51_000, color: "#fb923c" },
      { name: "Аренда + жкх", plan: 40_000, fact: 40_000, color: "#94a3b8" },
      { name: "Прочее", plan: 10_000, fact: 41_000, color: "#64748b" },
    ],
  },
};

/** План/факт для KPI и диаграмм по выбранному месяцу */
export function getBudgetPlanFactForMonth(
  year: number,
  monthIndex: number,
  rows?: BudgetTableRow[],
) {
  const totals = getBudgetTotalsForMonth(year, monthIndex, rows);
  const monthLabel = BUDGET_MONTHS[monthIndex] ?? "—";
  const decTotals = getBudgetTotalsForMonth(year, DEC, rows);
  const incomeScale = decTotals.income > 0 ? totals.income / decTotals.income : 1;
  const expenseScale = decTotals.expense > 0 ? totals.expense / decTotals.expense : 1;

  const incomeGroupSlices = rows ? buildBudgetGroupSlices(rows, monthIndex, "income") : [];
  const expenseGroupSlices = rows ? buildBudgetGroupSlices(rows, monthIndex, "expenses") : [];

  const incomeSlicesFromTable = incomeGroupSlices.map((s) => ({
    name: s.name,
    plan: s.value,
    fact: s.value,
    color: s.color,
  }));
  const expenseSlicesFromTable = expenseGroupSlices.map((s) => ({
    name: s.name,
    plan: s.value,
    fact: s.value,
    color: s.color,
  }));

  const staticIncomeSlices = budgetPlanFact.income.slices.map((s) => ({
    ...s,
    plan: Math.round(s.plan * incomeScale),
    fact: Math.round(s.fact * incomeScale),
  }));
  const staticExpenseSlices = budgetPlanFact.expense.slices.map((s) => ({
    ...s,
    plan: Math.round(s.plan * expenseScale),
    fact: Math.round(s.fact * expenseScale),
  }));

  return {
    monthLabel,
    monthIndex,
    income: {
      plan: Math.round(budgetPlanFact.income.plan * incomeScale),
      fact: totals.income,
      slices: incomeSlicesFromTable.length > 0 ? incomeSlicesFromTable : staticIncomeSlices,
    },
    expense: {
      plan: Math.round(budgetPlanFact.expense.plan * expenseScale),
      fact: totals.expense,
      slices: expenseSlicesFromTable.length > 0 ? expenseSlicesFromTable : staticExpenseSlices,
    },
  };
}

export function getBudgetTotalsForMonth(fiscalYear: number, monthIndex: number, rows?: BudgetTableRow[]) {
  const data = rows ?? getBudgetRowsForYear(fiscalYear);
  const income = data.find((r) => r.id === "income")?.months[monthIndex] ?? 0;
  const expense = data.find((r) => r.id === "expenses")?.months[monthIndex] ?? 0;
  return { income: income ?? 0, expense: expense ?? 0, net: (income ?? 0) - (expense ?? 0) };
}
