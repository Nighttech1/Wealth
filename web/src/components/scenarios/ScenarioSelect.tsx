import { GitBranchPlus, Loader2 } from "lucide-react";
import { useScenario } from "../../context/ScenarioContext";

interface ScenarioSelectProps {
  onCreateClick: () => void;
}

export function ScenarioSelect({ onCreateClick }: ScenarioSelectProps) {
  const { scenarios, loading, currentScenarioId, setCurrentScenarioId } = useScenario();

  return (
    <div className="flex items-center gap-2">
      <label className="sr-only" htmlFor="scenario-select">
        Сценарий What-If
      </label>
      <div className="relative">
        {loading && (
          <Loader2
            className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-cyan-400/70"
            aria-hidden
          />
        )}
        <select
          id="scenario-select"
          value={currentScenarioId ?? ""}
          onChange={(e) => setCurrentScenarioId(e.target.value || null)}
          className={`min-w-[9rem] max-w-[12rem] rounded-lg border border-slate-700/80 bg-slate-900/90 py-2 pr-8 font-mono text-xs text-slate-200 shadow-glow-sm transition focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/30 sm:min-w-[11rem] sm:max-w-[14rem] ${loading ? "pl-8" : "pl-3"}`}
        >
          <option value="">Базовый</option>
          {scenarios.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        onClick={onCreateClick}
        title="Новый сценарий"
        className="rounded-lg border border-slate-700/80 bg-slate-900/90 p-2 text-slate-400 transition hover:border-cyan-500/40 hover:text-cyan-400"
      >
        <GitBranchPlus className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
