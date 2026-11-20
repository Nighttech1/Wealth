/** Параметры расчёта финансовых показателей для конкретного года */
export interface YearFinancialParams {
  inflationPercent: number;
  baseIrrPercent: number;
}

export const DEFAULT_YEAR_FINANCIAL_PARAMS: YearFinancialParams = {
  inflationPercent: 8,
  baseIrrPercent: 12,
};

export function normalizeYearFinancialParams(
  raw: Partial<YearFinancialParams> | undefined,
): YearFinancialParams {
  return {
    inflationPercent:
      typeof raw?.inflationPercent === "number" && Number.isFinite(raw.inflationPercent)
        ? raw.inflationPercent
        : DEFAULT_YEAR_FINANCIAL_PARAMS.inflationPercent,
    baseIrrPercent:
      typeof raw?.baseIrrPercent === "number" && Number.isFinite(raw.baseIrrPercent)
        ? raw.baseIrrPercent
        : DEFAULT_YEAR_FINANCIAL_PARAMS.baseIrrPercent,
  };
}
