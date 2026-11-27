import type {
  CompareGlobalSettings,
  InvestmentScenario,
  RealEstateScenarioParams,
  ScenarioParams,
  VehicleScenarioParams,
} from "../types/investmentScenario";
import type { SimulationResult } from "../types/investmentScenario";

export interface InputTableRow {
  id: string;
  label: string;
  /** Какие типы активов показывают эту строку; пусто = все */
  assetTypes?: Array<"deposit" | "real_estate" | "vehicle">;
  getValue: (scenario: InvestmentScenario, global: CompareGlobalSettings) => number | string;
  setValue?: (
    scenario: InvestmentScenario,
    value: number,
  ) => Partial<ScenarioParams> | Partial<InvestmentScenario>;
  editable?: boolean;
  money?: boolean;
  percentToggle?: boolean;
}

export interface OutputTableRow {
  id: string;
  label: string;
  getValue: (result: SimulationResult, global: CompareGlobalSettings) => number | string;
  format?: "money" | "percent" | "text";
}

export const COMPARE_INPUT_ROWS: InputTableRow[] = [
  {
    id: "depositRate",
    label: "Ставка вклада / альтернатива",
    assetTypes: ["deposit"],
    getValue: (_s, g) => g.opportunityCostRate,
    editable: false,
  },
  {
    id: "propertyValue",
    label: "Стоимость объекта",
    money: true,
    assetTypes: ["real_estate"],
    getValue: (s) => (s.params as RealEstateScenarioParams).propertyValue,
    setValue: (_s, v) => ({ propertyValue: v }),
    editable: true,
  },
  {
    id: "downPayment",
    label: "Первоначальный взнос",
    assetTypes: ["real_estate", "vehicle"],
    getValue: (s) => {
      const p = s.params;
      if (p.type === "real_estate") return p.downPayment;
      if (p.type === "vehicle") return p.downPayment;
      return 0;
    },
    setValue: (_s, v) => ({ downPayment: v }),
    editable: true,
    percentToggle: true,
  },
  {
    id: "mortgageRate",
    label: "Ставка ипотеки",
    assetTypes: ["real_estate"],
    getValue: (s) => (s.params as RealEstateScenarioParams).mortgageRate,
    setValue: (_s, v) => ({ mortgageRate: v }),
    editable: true,
  },
  {
    id: "priceGrowth",
    label: "Рост цены",
    assetTypes: ["real_estate"],
    getValue: (s) => (s.params as RealEstateScenarioParams).priceGrowthRate,
    setValue: (_s, v) => ({ priceGrowthRate: v }),
    editable: true,
  },
  {
    id: "rental",
    label: "Аренда за месяц",
    money: true,
    assetTypes: ["real_estate"],
    getValue: (s) => (s.params as RealEstateScenarioParams).rentalIncomeMonthly,
    setValue: (_s, v) => ({ rentalIncomeMonthly: v }),
    editable: true,
  },
  {
    id: "reExpenses",
    label: "Расходы за месяц",
    money: true,
    assetTypes: ["real_estate"],
    getValue: (s) => (s.params as RealEstateScenarioParams).expensesMonthly,
    setValue: (_s, v) => ({ expensesMonthly: v }),
    editable: true,
  },
  {
    id: "vehiclePrice",
    label: "Стоимость авто",
    money: true,
    assetTypes: ["vehicle"],
    getValue: (s) => (s.params as VehicleScenarioParams).vehiclePrice,
    setValue: (_s, v) => ({ vehiclePrice: v }),
    editable: true,
  },
  {
    id: "loanRate",
    label: "Ставка кредита",
    assetTypes: ["vehicle"],
    getValue: (s) => (s.params as VehicleScenarioParams).loanRate,
    setValue: (_s, v) => ({ loanRate: v }),
    editable: true,
  },
  {
    id: "depreciation",
    label: "Амортизация",
    assetTypes: ["vehicle"],
    getValue: (s) => (s.params as VehicleScenarioParams).depreciationRate,
    setValue: (_s, v) => ({ depreciationRate: v }),
    editable: true,
  },
  {
    id: "ownershipCost",
    label: "Содержание за месяц",
    money: true,
    assetTypes: ["vehicle"],
    getValue: (s) => (s.params as VehicleScenarioParams).ownershipCostMonthly,
    setValue: (_s, v) => ({ ownershipCostMonthly: v }),
    editable: true,
  },
];

export const COMPARE_OUTPUT_ROWS: OutputTableRow[] = [
  {
    id: "netWealth",
    label: "Чистый капитал на конец срока",
    getValue: (r) => r.netWealth,
    format: "money",
  },
  {
    id: "irr",
    label: "IRR",
    getValue: (r) => r.irrPercent,
    format: "percent",
  },
  {
    id: "wealthY1",
    label: "Капитал через 1 год",
    getValue: (r) => r.wealthByYear[0] ?? 0,
    format: "money",
  },
  {
    id: "wealthMid",
    label: "Капитал на середине срока",
    getValue: (r, g) => {
      const mid = Math.max(0, Math.floor(g.horizonYears / 2) - 1);
      return r.wealthByYear[mid] ?? 0;
    },
    format: "money",
  },
  {
    id: "wealthEnd",
    label: "Капитал на последний год",
    getValue: (r, g) => r.wealthByYear[g.horizonYears - 1] ?? r.netWealth,
    format: "money",
  },
];

export function rowsForScenario(scenario: InvestmentScenario): InputTableRow[] {
  return COMPARE_INPUT_ROWS.filter(
    (row) => !row.assetTypes || row.assetTypes.includes(scenario.assetType),
  );
}

export function isDownPaymentPercent(scenario: InvestmentScenario): boolean {
  const p = scenario.params;
  if (p.type === "real_estate") return p.downPaymentIsPercent;
  if (p.type === "vehicle") return p.downPaymentIsPercent;
  return false;
}

export function toggleDownPaymentPercent(scenario: InvestmentScenario): Partial<ScenarioParams> {
  const p = scenario.params;
  if (p.type === "real_estate") return { downPaymentIsPercent: !p.downPaymentIsPercent };
  if (p.type === "vehicle") return { downPaymentIsPercent: !p.downPaymentIsPercent };
  return {};
}
