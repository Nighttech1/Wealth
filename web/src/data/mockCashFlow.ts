import type { CashFlowBudget } from "../types/budget";

/** Текущий месяц: доход ~450k, расход ~280k, дельта ~170k */
export const mockCashFlow: CashFlowBudget = {
  currency: "RUB",
  totalIncome: 450_000,
  totalExpense: 280_000,
  netCashFlow: 170_000,
  savingsRatePercent: 37.8,
  incomeItems: [
    { id: "salary", name: "Зарплата", actual: 320_000, limit: 320_000 },
    { id: "dividends", name: "Дивиденды", actual: 45_000, limit: 50_000 },
    { id: "rent", name: "Арендная плата (недвижимость)", actual: 65_000, limit: 70_000 },
    { id: "lease", name: "Доход от лизинга авто", actual: 20_000, limit: 25_000 },
  ],
  personalExpenses: [
    { id: "grocery", name: "Супермаркеты", actual: 42_000, limit: 45_000 },
    { id: "restaurants", name: "Рестораны", actual: 28_000, limit: 35_000 },
    { id: "subs", name: "Подписки", actual: 12_000, limit: 15_000 },
  ],
  operationalExpenses: [
    { id: "car_service", name: "ТО автомобиля", actual: 35_000, limit: 40_000 },
    { id: "insurance", name: "Страховка", actual: 28_000, limit: 30_000 },
    { id: "mortgage", name: "Ипотека / ремонт квартиры", actual: 135_000, limit: 140_000 },
  ],
  monthlyHistory: [
    { month: "Дек", income: 398_000, expense: 265_000, netFlow: 133_000 },
    { month: "Янв", income: 412_000, expense: 271_000, netFlow: 141_000 },
    { month: "Фев", income: 425_000, expense: 288_000, netFlow: 137_000 },
    { month: "Мар", income: 438_000, expense: 275_000, netFlow: 163_000 },
    { month: "Апр", income: 441_000, expense: 292_000, netFlow: 149_000 },
    { month: "Май", income: 450_000, expense: 280_000, netFlow: 170_000 },
  ],
  upcoming: [
    {
      id: "mortgage-due",
      title: "Оплата ипотеки",
      amount: -48_000,
      daysUntil: 3,
      type: "expense",
    },
    {
      id: "ofz-coupon",
      title: "Поступление купонов ОФЗ",
      amount: 12_400,
      daysUntil: 5,
      type: "income",
    },
    {
      id: "insurance",
      title: "Страховка автомобиля",
      amount: -18_500,
      daysUntil: 8,
      type: "expense",
    },
    {
      id: "salary",
      title: "Зачисление зарплаты",
      amount: 320_000,
      daysUntil: 12,
      type: "income",
    },
    {
      id: "rent-in",
      title: "Аренда от квартиры (Центр)",
      amount: 35_000,
      daysUntil: 14,
      type: "income",
    },
  ],
};
