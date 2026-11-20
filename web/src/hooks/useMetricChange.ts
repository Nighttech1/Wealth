import { useMemo } from "react";
import { useSettings } from "../context/SettingsContext";
import {
  COMPARISON_PERIOD_MONTHS,
  calcPointOverPeriodChange,
  calcSumOverPeriodChange,
} from "../utils/percentChange";

export function usePointChange(series: number[]): number | null {
  const { comparisonPeriod } = useSettings();
  return useMemo(() => {
    const months = COMPARISON_PERIOD_MONTHS[comparisonPeriod];
    return calcPointOverPeriodChange(series, months);
  }, [series, comparisonPeriod]);
}

export function useSumChange(series: number[]): number | null {
  const { comparisonPeriod } = useSettings();
  return useMemo(() => {
    const months = COMPARISON_PERIOD_MONTHS[comparisonPeriod];
    return calcSumOverPeriodChange(series, months);
  }, [series, comparisonPeriod]);
}
