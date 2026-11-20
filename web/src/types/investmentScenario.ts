/** Глобальные параметры симуляции What-If */
export interface CompareGlobalSettings {
  initialCash: number;
  horizonYears: number;
  opportunityCostRate: number;
}

export type ScenarioAssetType = "deposit" | "real_estate" | "vehicle";

export interface DepositScenarioParams {
  type: "deposit";
}

export interface RealEstateScenarioParams {
  type: "real_estate";
  propertyValue: number;
  downPayment: number;
  downPaymentIsPercent: boolean;
  mortgageRate: number;
  priceGrowthRate: number;
  rentalIncomeMonthly: number;
  expensesMonthly: number;
}

export interface VehicleScenarioParams {
  type: "vehicle";
  vehiclePrice: number;
  downPayment: number;
  downPaymentIsPercent: boolean;
  loanRate: number;
  depreciationRate: number;
  ownershipCostMonthly: number;
}

export type ScenarioParams =
  | DepositScenarioParams
  | RealEstateScenarioParams
  | VehicleScenarioParams;

export interface InvestmentScenario {
  id: string;
  name: string;
  assetType: ScenarioAssetType;
  params: ScenarioParams;
}

export interface SimulationResult {
  netWealth: number;
  irrPercent: number;
  /** Чистый капитал на конец каждого года симуляции (длина = horizonYears) */
  wealthByYear: number[];
  externalCashFlows: number[];
}

export const DEFAULT_COMPARE_GLOBAL: CompareGlobalSettings = {
  initialCash: 3_000_000,
  horizonYears: 5,
  opportunityCostRate: 14,
};

export const DEFAULT_SCENARIOS: InvestmentScenario[] = [
  {
    id: "deposit",
    name: "Банковский вклад",
    assetType: "deposit",
    params: { type: "deposit" },
  },
  {
    id: "apartment-1",
    name: "Квартира",
    assetType: "real_estate",
    params: {
      type: "real_estate",
      propertyValue: 12_000_000,
      downPayment: 20,
      downPaymentIsPercent: true,
      mortgageRate: 18,
      priceGrowthRate: 5,
      rentalIncomeMonthly: 60_000,
      expensesMonthly: 15_000,
    },
  },
  {
    id: "car-1",
    name: "Автомобиль",
    assetType: "vehicle",
    params: {
      type: "vehicle",
      vehiclePrice: 4_000_000,
      downPayment: 30,
      downPaymentIsPercent: true,
      loanRate: 16,
      depreciationRate: 15,
      ownershipCostMonthly: 25_000,
    },
  },
];

export function createScenario(
  assetType: ScenarioAssetType,
  name: string,
): InvestmentScenario {
  const id = `${assetType}-${Date.now()}`;
  if (assetType === "deposit") {
    return { id, name, assetType, params: { type: "deposit" } };
  }
  if (assetType === "real_estate") {
    return {
      id,
      name,
      assetType,
      params: {
        type: "real_estate",
        propertyValue: 12_000_000,
        downPayment: 20,
        downPaymentIsPercent: true,
        mortgageRate: 18,
        priceGrowthRate: 5,
        rentalIncomeMonthly: 50_000,
        expensesMonthly: 12_000,
      },
    };
  }
  return {
    id,
    name,
    assetType,
    params: {
      type: "vehicle",
      vehiclePrice: 3_500_000,
      downPayment: 30,
      downPaymentIsPercent: true,
      loanRate: 16,
      depreciationRate: 15,
      ownershipCostMonthly: 22_000,
    },
  };
}
