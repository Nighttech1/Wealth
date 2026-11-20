import { Loader2 } from "lucide-react";
import { useScenario } from "../../context/ScenarioContext";
import { useScenarioOverlay } from "../../hooks/useScenarioOverlay";
import { formatRub } from "../../utils/format";

export function ScenarioOverlayBanner() {
  const { currentScenario, currentScenarioId } = useScenario();
  const overlay = useScenarioOverlay();

  if (!currentScenarioId) return null;

  return (
    <div className="mb-6 rounded-xl border border-cyan-500/25 bg-cyan-500/5 px-4 py-3 md:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="font-mono text-xs uppercase tracking-wider text-cyan-400">
          Сценарий: {currentScenario?.name ?? "…"}
        </p>
        {overlay.loading && (
          <Loader2 className="h-4 w-4 animate-spin text-cyan-400/70" aria-label="Загрузка" />
        )}
        {overlay.error && (
          <span className="text-xs text-rose-400">{overlay.error}</span>
        )}
        {!overlay.loading && !overlay.error && overlay.scenarioApplied && (
          <div className="flex flex-wrap gap-4 font-mono text-xs text-slate-400">
            {overlay.netWorth != null && (
              <span>
                Капитал (overlay):{" "}
                <span className="text-cyan-300">{formatRub(overlay.netWorth)}</span>
              </span>
            )}
            {overlay.budgetExpense != null && (
              <span>
                Расход 30д:{" "}
                <span className="text-amber-300/90">{formatRub(overlay.budgetExpense)}</span>
              </span>
            )}
            {overlay.investmentsTotal != null && (
              <span>
                Фин. рынок:{" "}
                <span className="text-emerald-300/90">{formatRub(overlay.investmentsTotal)}</span>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
