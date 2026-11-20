import type { CompareGlobalSettings } from "../../../types/investmentScenario";
import { MoneyInput } from "../../ui/MoneyInput";

interface CompareGlobalPanelProps {
  settings: CompareGlobalSettings;
  onChange: (patch: Partial<CompareGlobalSettings>) => void;
}

export function CompareGlobalPanel({ settings, onChange }: CompareGlobalPanelProps) {
  return (
    <section className="glass-card border border-slate-800/80 p-5 shadow-glow-sm md:p-6">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Глобальные параметры симуляции
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Общие вводные для всех сценариев — один и тот же стартовый капитал и горизонт.
      </p>

      <div className="mt-5 grid gap-5 md:grid-cols-3">
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Свободный капитал
          </span>
          <MoneyInput
            value={settings.initialCash}
            onValueChange={(n) => onChange({ initialCash: n })}
            className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 font-mono text-sm text-cyan-300 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
          />
        </label>

        <label className="block md:col-span-1">
          <span className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-500">
            <span>Срок симуляции</span>
            <span className="font-mono text-cyan-400">{settings.horizonYears} лет</span>
          </span>
          <input
            type="range"
            min={1}
            max={10}
            step={1}
            value={settings.horizonYears}
            onChange={(e) => onChange({ horizonYears: Number(e.target.value) })}
            className="mt-4 w-full accent-cyan-400"
          />
          <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-600">
            <span>1</span>
            <span>10</span>
          </div>
        </label>

        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Базовая ставка / вклад (%)
          </span>
          <input
            type="number"
            step="0.1"
            min={0}
            max={100}
            value={settings.opportunityCostRate}
            onChange={(e) =>
              onChange({ opportunityCostRate: Number(e.target.value.replace(",", ".")) || 0 })
            }
            className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 font-mono text-sm text-emerald-400 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
          />
        </label>
      </div>
    </section>
  );
}
