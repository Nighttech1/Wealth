import { useEffect, useState } from "react";
import { useScenario } from "../context/ScenarioContext";
import { financeApi } from "../services/financeApi";

export interface ScenarioOverlayData {
  assetsTotal: number | null;
  budgetIncome: number | null;
  budgetExpense: number | null;
  investmentsTotal: number | null;
  netWorth: number | null;
  scenarioApplied: boolean;
  loading: boolean;
  error: string | null;
}

export function useScenarioOverlay(): ScenarioOverlayData {
  const { currentScenarioId } = useScenario();
  const [state, setState] = useState<ScenarioOverlayData>({
    assetsTotal: null,
    budgetIncome: null,
    budgetExpense: null,
    investmentsTotal: null,
    netWorth: null,
    scenarioApplied: false,
    loading: false,
    error: null,
  });

  useEffect(() => {
    if (!currentScenarioId) {
      setState({
        assetsTotal: null,
        budgetIncome: null,
        budgetExpense: null,
        investmentsTotal: null,
        netWorth: null,
        scenarioApplied: false,
        loading: false,
        error: null,
      });
      return;
    }

    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));

    (async () => {
      try {
        const [assets, budget, investments, dashboard] = await Promise.all([
          financeApi.assetsSummary(currentScenarioId),
          financeApi.budget(currentScenarioId),
          financeApi.investments(currentScenarioId),
          financeApi.dashboard(currentScenarioId),
        ]);
        if (cancelled) return;
        setState({
          assetsTotal: assets.total_value,
          budgetIncome: budget.income_30d,
          budgetExpense: budget.expense_30d,
          investmentsTotal: investments.total_value,
          netWorth: dashboard.net_worth_estimate,
          scenarioApplied: Boolean(
            assets.scenario_applied ||
              budget.scenario_applied ||
              investments.scenario_applied ||
              dashboard.scenario_applied,
          ),
          loading: false,
          error: null,
        });
      } catch (e) {
        if (cancelled) return;
        setState({
          assetsTotal: null,
          budgetIncome: null,
          budgetExpense: null,
          investmentsTotal: null,
          netWorth: null,
          scenarioApplied: false,
          loading: false,
          error: e instanceof Error ? e.message : "Ошибка загрузки сценария",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentScenarioId]);

  return state;
}
