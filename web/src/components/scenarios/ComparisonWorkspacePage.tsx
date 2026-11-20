import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  createScenario,
  type CompareGlobalSettings,
  type InvestmentScenario,
  type RealEstateScenarioParams,
  type ScenarioAssetType,
  type ScenarioParams,
} from "../../types/investmentScenario";
import type { ComparisonSession } from "../../types/comparisonSession";
import type { MortgageScheduleRow } from "../../types/mortgageSchedule";
import { useAppRestore } from "../../context/AppRestoreContext";
import {
  loadComparisonSession,
  saveComparisonSession,
} from "../../utils/comparisonSessionStore";
import {
  rankScenarioResults,
  simulateScenario,
} from "../../utils/investmentScenarioEngine";
import { generateMortgageSchedule } from "../../utils/mortgageSchedule";
import { CompareGlobalPanel } from "./compare/CompareGlobalPanel";
import { ComparisonInputTable } from "./compare/ComparisonInputTable";
import { ComparisonMultiChart } from "./compare/ComparisonMultiChart";
import { ComparisonOutputTable } from "./compare/ComparisonOutputTable";
import { MortgageScheduleModal } from "./compare/MortgageScheduleModal";

const ADD_OPTIONS: { type: ScenarioAssetType; label: string }[] = [
  { type: "deposit", label: "+ Вклад" },
  { type: "real_estate", label: "+ Квартира" },
  { type: "vehicle", label: "+ Авто" },
];

function syncMortgageSchedules(
  session: ComparisonSession,
  scenarios: InvestmentScenario[],
  global: CompareGlobalSettings,
): Record<string, MortgageScheduleRow[]> {
  const next = { ...session.mortgageSchedules };
  for (const s of scenarios) {
    if (s.assetType !== "real_estate" || s.params.type !== "real_estate") continue;
    const existing = next[s.id];
    const neededLen = global.horizonYears * 12;
    if (!existing || existing.length !== neededLen) {
      next[s.id] = generateMortgageSchedule(s.params, global);
    }
  }
  for (const id of Object.keys(next)) {
    if (!scenarios.some((s) => s.id === id)) delete next[id];
  }
  return next;
}

export function ComparisonWorkspacePage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const { restoreGeneration } = useAppRestore();
  const [session, setSession] = useState<ComparisonSession | null>(null);
  const [mortgageModalId, setMortgageModalId] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    const loaded = loadComparisonSession(sessionId);
    if (!loaded) {
      navigate("/scenarios/compare", { replace: true });
      return;
    }
    const mortgageSchedules = syncMortgageSchedules(loaded, loaded.scenarios, loaded.global);
    const next = { ...loaded, mortgageSchedules };
    if (JSON.stringify(mortgageSchedules) !== JSON.stringify(loaded.mortgageSchedules)) {
      saveComparisonSession(next);
    }
    setSession(next);
  }, [sessionId, navigate]);

  useEffect(() => {
    if (restoreGeneration === 0 || !sessionId) return;
    const loaded = loadComparisonSession(sessionId);
    if (!loaded) {
      navigate("/scenarios/compare", { replace: true });
      return;
    }
    const mortgageSchedules = syncMortgageSchedules(loaded, loaded.scenarios, loaded.global);
    setSession({ ...loaded, mortgageSchedules });
  }, [restoreGeneration, sessionId, navigate]);

  const persist = useCallback((next: ComparisonSession) => {
    saveComparisonSession(next);
    setSession(next);
  }, []);

  const updateGlobal = (patch: Partial<CompareGlobalSettings>) => {
    if (!session) return;
    const global = { ...session.global, ...patch };
    const mortgageSchedules = syncMortgageSchedules(session, session.scenarios, global);
    persist({ ...session, global, mortgageSchedules });
  };

  const updateScenario = (id: string, patch: Partial<InvestmentScenario>) => {
    if (!session) return;
    const scenarios = session.scenarios.map((s) => (s.id === id ? { ...s, ...patch } : s));
    let mortgageSchedules = session.mortgageSchedules;
    const updated = scenarios.find((s) => s.id === id);
    if (updated?.assetType === "real_estate" && updated.params.type === "real_estate") {
      mortgageSchedules = {
        ...mortgageSchedules,
        [id]: generateMortgageSchedule(updated.params, session.global),
      };
    }
    persist({ ...session, scenarios, mortgageSchedules });
  };

  const updateScenarioParams = (id: string, patch: Partial<ScenarioParams>) => {
    if (!session) return;
    const scenarios = session.scenarios.map((s) =>
      s.id === id ? { ...s, params: { ...s.params, ...patch } as ScenarioParams } : s,
    );
    let mortgageSchedules = session.mortgageSchedules;
    const updated = scenarios.find((s) => s.id === id);
    if (updated?.assetType === "real_estate" && updated.params.type === "real_estate") {
      mortgageSchedules = {
        ...mortgageSchedules,
        [id]: generateMortgageSchedule(updated.params, session.global),
      };
    }
    persist({ ...session, scenarios, mortgageSchedules });
  };

  const addScenario = (type: ScenarioAssetType) => {
    if (!session) return;
    const count = session.scenarios.filter((s) => s.assetType === type).length + 1;
    const names: Record<ScenarioAssetType, string> = {
      deposit: "Вклад",
      real_estate: "Квартира",
      vehicle: "Автомобиль",
    };
    const name = count > 1 ? `${names[type]} ${count}` : names[type];
    const scenario = createScenario(type, name);
    const scenarios = [...session.scenarios, scenario];
    let mortgageSchedules = session.mortgageSchedules;
    if (scenario.assetType === "real_estate" && scenario.params.type === "real_estate") {
      mortgageSchedules = {
        ...mortgageSchedules,
        [scenario.id]: generateMortgageSchedule(scenario.params, session.global),
      };
    }
    persist({ ...session, scenarios, mortgageSchedules });
  };

  const removeScenario = (id: string) => {
    if (!session || session.scenarios.length <= 1) return;
    const scenarios = session.scenarios.filter((s) => s.id !== id);
    const mortgageSchedules = { ...session.mortgageSchedules };
    delete mortgageSchedules[id];
    persist({ ...session, scenarios, mortgageSchedules });
  };

  const updateMortgageSchedule = (scenarioId: string, rows: MortgageScheduleRow[]) => {
    if (!session) return;
    persist({
      ...session,
      mortgageSchedules: { ...session.mortgageSchedules, [scenarioId]: rows },
    });
  };

  const results = useMemo(() => {
    if (!session) return [];
    return session.scenarios.map((s) =>
      simulateScenario(s, session.global, {
        mortgageSchedule:
          s.assetType === "real_estate" ? session.mortgageSchedules[s.id] : undefined,
      }),
    );
  }, [session]);

  const { winnerIndex, loserIndex } = useMemo(() => rankScenarioResults(results), [results]);

  const mortgageScenario = session?.scenarios.find((s) => s.id === mortgageModalId);
  const mortgageParams =
    mortgageScenario?.params.type === "real_estate"
      ? (mortgageScenario.params as RealEstateScenarioParams)
      : null;

  if (!session) {
    return (
      <main className="mx-auto max-w-[90rem] px-4 py-10 text-center text-slate-500">
        Загрузка сравнения…
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[90rem] px-4 py-6 md:px-8 md:py-10">
      <header className="mb-6 flex flex-wrap items-center gap-4">
        <Link
          to="/scenarios/compare"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-400 hover:text-cyan-300"
        >
          <ArrowLeft className="h-4 w-4" />
          К списку
        </Link>
        <input
          type="text"
          value={session.name}
          onChange={(e) => persist({ ...session, name: e.target.value })}
          className="flex-1 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2 text-xl font-bold text-white focus:border-cyan-500/50 focus:outline-none"
        />
      </header>

      <CompareGlobalPanel settings={session.global} onChange={updateGlobal} />

      <div className="mt-4 flex flex-wrap gap-2">
        {ADD_OPTIONS.map(({ type, label }) => (
          <button
            key={type}
            type="button"
            onClick={() => addScenario(type)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 font-mono text-xs text-slate-400 transition hover:border-cyan-500/40 hover:text-cyan-300"
          >
            <Plus className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
        {session.scenarios.length > 1 && (
          <button
            type="button"
            onClick={() => {
              const last = session.scenarios[session.scenarios.length - 1];
              if (last) removeScenario(last.id);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-2 font-mono text-xs text-rose-400 hover:bg-rose-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Удалить последний вариант
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ComparisonInputTable
          scenarios={session.scenarios}
          global={session.global}
          onUpdateParams={updateScenarioParams}
          onUpdateScenario={updateScenario}
          onOpenMortgage={setMortgageModalId}
        />
        <ComparisonOutputTable
          scenarios={session.scenarios}
          results={results}
          global={session.global}
          winnerIndex={winnerIndex}
          loserIndex={loserIndex}
        />
      </div>

      <div className="mt-4">
        <ComparisonMultiChart
          scenarios={session.scenarios}
          results={results}
          horizonYears={session.global.horizonYears}
        />
      </div>

      {mortgageModalId && mortgageParams && mortgageScenario && (
        <MortgageScheduleModal
          open
          scenarioName={mortgageScenario.name}
          params={mortgageParams}
          schedule={session.mortgageSchedules[mortgageModalId] ?? []}
          onClose={() => setMortgageModalId(null)}
          onScheduleChange={(rows) => updateMortgageSchedule(mortgageModalId, rows)}
        />
      )}
    </main>
  );
}
