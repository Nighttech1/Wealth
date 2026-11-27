import type { CompareGlobalSettings, InvestmentScenario } from "../../../types/investmentScenario";
import type { SimulationResult } from "../../../types/investmentScenario";
import { COMPARE_OUTPUT_ROWS } from "../../../utils/comparisonTables";
import { useValuation } from "../../../context/ValuationContext";

interface ComparisonOutputTableProps {
  scenarios: InvestmentScenario[];
  results: SimulationResult[];
  global: CompareGlobalSettings;
  winnerIndex: number | null;
  loserIndex: number | null;
}

export function ComparisonOutputTable({
  scenarios,
  results,
  global,
  winnerIndex,
  loserIndex,
}: ComparisonOutputTableProps) {
  const { plain, currency } = useValuation();
  return (
    <section className="glass-card border border-slate-800/80 p-4 shadow-glow-sm overflow-x-auto">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Выходные финансовые показатели
      </h2>
      <p className="mt-1 text-xs text-slate-400">Капитал в {currency}, IRR в процентах годовых.</p>
      <table className="mt-3 w-full min-w-[480px] border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-800">
            <th className="px-2 py-2 text-left text-[10px] font-medium uppercase text-slate-500">
              Показатель
            </th>
            {scenarios.map((s, i) => (
              <th
                key={s.id}
                className={`px-2 py-2 text-center text-xs ${
                  winnerIndex === i
                    ? "text-emerald-400"
                    : loserIndex === i
                      ? "text-rose-400"
                      : "text-slate-300"
                }`}
              >
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {COMPARE_OUTPUT_ROWS.map((row) => (
            <tr key={row.id} className="border-b border-slate-800/60">
              <td className="px-2 py-1.5 text-slate-400">{row.label}</td>
              {scenarios.map((s, i) => {
                const result = results[i]!;
                const raw = row.getValue(result, global);
                let display: string;
                if (row.format === "money" && typeof raw === "number") {
                  display = plain(raw);
                } else if (row.format === "percent" && typeof raw === "number") {
                  display = raw.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
                } else {
                  display = String(raw);
                }
                return (
                  <td
                    key={s.id}
                    className={`px-2 py-1.5 text-center font-mono tabular-nums ${
                      winnerIndex === i && row.id === "netWealth"
                        ? "text-emerald-300"
                        : "text-slate-200"
                    }`}
                  >
                    {display}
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
