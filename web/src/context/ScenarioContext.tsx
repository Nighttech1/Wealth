import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { scenariosApi, type ScenarioDto } from "../services/scenariosApi";
import { useAppRestore } from "./AppRestoreContext";

const SCENARIO_KEY = "ws-current-scenario-id";

interface ScenarioContextValue {
  scenarios: ScenarioDto[];
  loading: boolean;
  currentScenarioId: string | null;
  currentScenario: ScenarioDto | null;
  setCurrentScenarioId: (id: string | null) => void;
  refreshScenarios: () => Promise<void>;
  createFromText: (name: string, text: string) => Promise<ScenarioDto>;
}

const ScenarioContext = createContext<ScenarioContextValue | null>(null);

export function ScenarioProvider({ children }: { children: ReactNode }) {
  const [scenarios, setScenarios] = useState<ScenarioDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentScenarioId, setCurrentScenarioIdState] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SCENARIO_KEY);
    } catch {
      return null;
    }
  });
  const { restoreGeneration } = useAppRestore();

  const setCurrentScenarioId = useCallback((id: string | null) => {
    setCurrentScenarioIdState(id);
    try {
      if (id) localStorage.setItem(SCENARIO_KEY, id);
      else localStorage.removeItem(SCENARIO_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const refreshScenarios = useCallback(async () => {
    setLoading(true);
    try {
      const list = await scenariosApi.list();
      setScenarios(list);
      if (currentScenarioId && !list.some((s) => s.id === currentScenarioId)) {
        setCurrentScenarioId(null);
      }
    } catch {
      setScenarios([]);
    } finally {
      setLoading(false);
    }
  }, [currentScenarioId, setCurrentScenarioId]);

  useEffect(() => {
    if (restoreGeneration === 0) return;
    try {
      setCurrentScenarioIdState(localStorage.getItem(SCENARIO_KEY));
    } catch {
      setCurrentScenarioIdState(null);
    }
    void refreshScenarios();
  }, [restoreGeneration, refreshScenarios]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const list = await scenariosApi.list();
        setScenarios(list);
      } catch {
        setScenarios([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const createFromText = useCallback(
    async (name: string, text: string) => {
      const parsed = await scenariosApi.parse(text);
      const created = await scenariosApi.create({
        name,
        rules_payload: parsed.rules_payload,
      });
      await refreshScenarios();
      setCurrentScenarioId(created.id);
      return created;
    },
    [refreshScenarios, setCurrentScenarioId],
  );

  const currentScenario = useMemo(
    () => scenarios.find((s) => s.id === currentScenarioId) ?? null,
    [scenarios, currentScenarioId],
  );

  const value = useMemo(
    () => ({
      scenarios,
      loading,
      currentScenarioId,
      currentScenario,
      setCurrentScenarioId,
      refreshScenarios,
      createFromText,
    }),
    [
      scenarios,
      loading,
      currentScenarioId,
      currentScenario,
      setCurrentScenarioId,
      refreshScenarios,
      createFromText,
    ],
  );

  return <ScenarioContext.Provider value={value}>{children}</ScenarioContext.Provider>;
}

export function useScenario(): ScenarioContextValue {
  const ctx = useContext(ScenarioContext);
  if (!ctx) throw new Error("useScenario вне ScenarioProvider");
  return ctx;
}
