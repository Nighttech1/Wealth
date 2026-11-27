import type {
  CompareGlobalSettings,
  InvestmentScenario,
  ScenarioParams,
} from "../../../types/investmentScenario";
import {
  COMPARE_INPUT_ROWS,
  isDownPaymentPercent,
  toggleDownPaymentPercent,
} from "../../../utils/comparisonTables";
import { MoneyInput } from "../../ui/MoneyInput";

interface ComparisonInputTableProps {
  scenarios: InvestmentScenario[];
  global: CompareGlobalSettings;
  onUpdateParams: (id: string, patch: Partial<ScenarioParams>) => void;
  onUpdateScenario: (id: string, patch: Partial<InvestmentScenario>) => void;
  onOpenMortgage?: (scenarioId: string) => void;
}

const inputClass =
  "w-full min-w-[72px] rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-200";

export function ComparisonInputTable({
  scenarios,
  global,
  onUpdateParams,
  onUpdateScenario,
  onOpenMortgage,
}: ComparisonInputTableProps) {
  return (
    <section className="glass-card border border-slate-800/80 p-4 shadow-glow-sm overflow-x-auto">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Вводные параметры
      </h2>
      <p className="mt-1 text-xs text-slate-400">Суммы в рублях. Ставки, рост цены и амортизация — в процентах за год.</p>
      <table className="mt-3 w-full min-w-[480px] border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-800">
            <th className="px-2 py-2 text-left text-[10px] font-medium uppercase text-slate-500">
              Показатель
            </th>
            {scenarios.map((s) => (
              <th key={s.id} className="px-2 py-2 text-center">
                <input
                  type="text"
                  value={s.name}
                  onChange={(e) => onUpdateScenario(s.id, { name: e.target.value })}
                  className="w-full rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-center text-xs text-cyan-300"
                />
                {s.assetType === "real_estate" && onOpenMortgage && (
                  <button
                    type="button"
                    onClick={() => onOpenMortgage(s.id)}
                    className="mt-1 w-full rounded border border-violet-500/30 bg-violet-500/10 px-1 py-0.5 text-[10px] text-violet-300 hover:bg-violet-500/20"
                  >
                    Ипотека →
                  </button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {COMPARE_INPUT_ROWS.map((row) => (
            <tr key={row.id} className="border-b border-slate-800/60">
              <td className="px-2 py-1.5 text-slate-400">{row.label}</td>
              {scenarios.map((scenario) => {
                if (row.assetTypes && !row.assetTypes.includes(scenario.assetType)) {
                  return (
                    <td key={scenario.id} className="px-2 py-1.5 text-center text-slate-700">
                      —
                    </td>
                  );
                }
                const raw = row.getValue(scenario, global);
                const isPercentRow = row.id === "downPayment" && isDownPaymentPercent(scenario);

                if (!row.editable) {
                  return (
                    <td key={scenario.id} className="px-2 py-1.5 text-center font-mono text-slate-300">
                      {typeof raw === "number" ? raw.toLocaleString("ru-RU") : raw}
                    </td>
                  );
                }

                return (
                  <td key={scenario.id} className="px-2 py-1.5">
                    <div className="flex items-center gap-1">
                      {row.percentToggle && (
                        <button
                          type="button"
                          aria-label={`Первоначальный взнос · ${scenario.name} · ${isPercentRow ? "доля в процентах" : "сумма в рублях"}`}
                          title="Переключить между суммой в рублях и долей в процентах"
                          onClick={() =>
                            onUpdateParams(scenario.id, toggleDownPaymentPercent(scenario))
                          }
                          className={`shrink-0 rounded px-1 py-0.5 text-[9px] ${
                            isPercentRow
                              ? "bg-cyan-500/20 text-cyan-300"
                              : "text-slate-500 hover:text-slate-300"
                          }`}
                        >
                          {isPercentRow ? "Доля" : "Сумма"}
                        </button>
                      )}
                      {row.percentToggle || row.money ? (
                        <MoneyInput
                          value={typeof raw === "number" ? raw : 0}
                          onValueChange={(v) => {
                            const patch = row.setValue?.(scenario, v);
                            if (patch) onUpdateParams(scenario.id, patch as Partial<ScenarioParams>);
                          }}
                          className={inputClass}
                        />
                      ) : (
                        <input
                          type="number"
                          value={typeof raw === "number" ? raw : 0}
                          onChange={(e) => {
                            const v = Number(e.target.value.replace(",", ".")) || 0;
                            const patch = row.setValue?.(scenario, v);
                            if (patch) onUpdateParams(scenario.id, patch as Partial<ScenarioParams>);
                          }}
                          className={inputClass}
                        />
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
