import type { MortgageScheduleRow } from "./mortgageSchedule";
import {
  DEFAULT_COMPARE_GLOBAL,
  DEFAULT_SCENARIOS,
  type CompareGlobalSettings,
  type InvestmentScenario,
} from "./investmentScenario";

export interface ComparisonSession {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  global: CompareGlobalSettings;
  scenarios: InvestmentScenario[];
  /** Расписание ипотеки по id варианта (только real_estate) */
  mortgageSchedules: Record<string, MortgageScheduleRow[]>;
}

export function createComparisonSession(name: string): ComparisonSession {
  const now = new Date().toISOString();
  return {
    id: `cmp-${Date.now()}`,
    name,
    createdAt: now,
    updatedAt: now,
    global: { ...DEFAULT_COMPARE_GLOBAL },
    scenarios: DEFAULT_SCENARIOS.map((s) => ({
      ...s,
      id: `${s.assetType}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    })),
    mortgageSchedules: {},
  };
}
