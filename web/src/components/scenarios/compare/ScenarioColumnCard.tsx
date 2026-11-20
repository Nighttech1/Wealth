import { Building2, Car, Landmark, Trash2, Trophy, TrendingDown } from "lucide-react";
import type {
  InvestmentScenario,
  RealEstateScenarioParams,
  ScenarioParams,
  VehicleScenarioParams,
} from "../../../types/investmentScenario";
import type { SimulationResult } from "../../../types/investmentScenario";
import { formatRub } from "../../../utils/format";
import { MoneyInput } from "../../ui/MoneyInput";
import { ScenarioWealthChart } from "./ScenarioWealthChart";

const TYPE_META = {
  deposit: { icon: Landmark, label: "Вклад", color: "#4ade80" },
  real_estate: { icon: Building2, label: "Недвижимость", color: "#a78bfa" },
  vehicle: { icon: Car, label: "Автомобиль", color: "#22d3ee" },
} as const;

interface ScenarioColumnCardProps {
  scenario: InvestmentScenario;
  result: SimulationResult;
  horizonYears: number;
  highlight: "winner" | "loser" | null;
  onUpdate: (patch: Partial<InvestmentScenario>) => void;
  onUpdateParams: (patch: Partial<ScenarioParams>) => void;
  onRemove?: () => void;
  canRemove: boolean;
}

function PercentOrMoneyToggle({
  isPercent,
  onChange,
}: {
  isPercent: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-slate-800 p-0.5">
      <button
        type="button"
        onClick={() => onChange(false)}
        className={`rounded-md px-2 py-0.5 text-[10px] ${!isPercent ? "bg-cyan-500/20 text-cyan-300" : "text-slate-500"}`}
      >
        ₽
      </button>
      <button
        type="button"
        onClick={() => onChange(true)}
        className={`rounded-md px-2 py-0.5 text-[10px] ${isPercent ? "bg-cyan-500/20 text-cyan-300" : "text-slate-500"}`}
      >
        %
      </button>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
        {label}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

const inputClass =
  "w-full rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 font-mono text-sm text-slate-200 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/40";

export function ScenarioColumnCard({
  scenario,
  result,
  horizonYears,
  highlight,
  onUpdate,
  onUpdateParams,
  onRemove,
  canRemove,
}: ScenarioColumnCardProps) {
  const meta = TYPE_META[scenario.assetType];
  const Icon = meta.icon;

  const borderClass =
    highlight === "winner"
      ? "border-emerald-500/60 shadow-[0_0_24px_rgba(74,222,128,0.15)]"
      : highlight === "loser"
        ? "border-rose-500/50 shadow-[0_0_20px_rgba(251,113,133,0.12)]"
        : "border-slate-800/80";

  const renderRealEstateFields = (p: RealEstateScenarioParams) => (
    <div className="space-y-3">
      <Field label="Стоимость объекта, ₽">
        <MoneyInput
          value={p.propertyValue}
          onValueChange={(n) => onUpdateParams({ propertyValue: n })}
          className={inputClass}
        />
      </Field>
      <Field label="Первоначальный взнос">
        <div className="flex gap-2">
          <MoneyInput
            value={p.downPayment}
            onValueChange={(n) => onUpdateParams({ downPayment: n })}
            className={inputClass}
          />
          <PercentOrMoneyToggle
            isPercent={p.downPaymentIsPercent}
            onChange={(v) => onUpdateParams({ downPaymentIsPercent: v })}
          />
        </div>
      </Field>
      <Field label="Ставка по ипотеке, %">
        <input
          type="number"
          step="0.1"
          value={p.mortgageRate}
          onChange={(e) => onUpdateParams({ mortgageRate: Number(e.target.value) || 0 })}
          className={inputClass}
        />
      </Field>
      <Field label="Рост цены, % в год">
        <input
          type="number"
          step="0.1"
          value={p.priceGrowthRate}
          onChange={(e) => onUpdateParams({ priceGrowthRate: Number(e.target.value) || 0 })}
          className={inputClass}
        />
      </Field>
      <Field label="Аренда, ₽/мес">
        <MoneyInput
          value={p.rentalIncomeMonthly}
          onValueChange={(n) => onUpdateParams({ rentalIncomeMonthly: n })}
          className={inputClass}
        />
      </Field>
      <Field label="Расходы, ₽/мес">
        <MoneyInput
          value={p.expensesMonthly}
          onValueChange={(n) => onUpdateParams({ expensesMonthly: n })}
          className={inputClass}
        />
      </Field>
    </div>
  );

  const renderVehicleFields = (p: VehicleScenarioParams) => (
    <div className="space-y-3">
      <Field label="Стоимость авто, ₽">
        <MoneyInput
          value={p.vehiclePrice}
          onValueChange={(n) => onUpdateParams({ vehiclePrice: n })}
          className={inputClass}
        />
      </Field>
      <Field label="Первоначальный взнос">
        <div className="flex gap-2">
          <MoneyInput
            value={p.downPayment}
            onValueChange={(n) => onUpdateParams({ downPayment: n })}
            className={inputClass}
          />
          <PercentOrMoneyToggle
            isPercent={p.downPaymentIsPercent}
            onChange={(v) => onUpdateParams({ downPaymentIsPercent: v })}
          />
        </div>
      </Field>
      <Field label="Ставка автокредита, %">
        <input
          type="number"
          step="0.1"
          value={p.loanRate}
          onChange={(e) => onUpdateParams({ loanRate: Number(e.target.value) || 0 })}
          className={inputClass}
        />
      </Field>
      <Field label="Амортизация, % в год">
        <input
          type="number"
          step="0.1"
          value={p.depreciationRate}
          onChange={(e) => onUpdateParams({ depreciationRate: Number(e.target.value) || 0 })}
          className={inputClass}
        />
      </Field>
      <Field label="Владение (ТО, страховка), ₽/мес">
        <MoneyInput
          value={p.ownershipCostMonthly}
          onValueChange={(n) => onUpdateParams({ ownershipCostMonthly: n })}
          className={inputClass}
        />
      </Field>
    </div>
  );

  return (
    <article
      className={`glass-card flex min-w-[280px] flex-1 flex-col border p-4 transition md:min-w-[300px] md:p-5 ${borderClass}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800"
            style={{ color: meta.color }}
          >
            <Icon className="h-4 w-4" />
          </span>
          <div>
            <input
              type="text"
              value={scenario.name}
              onChange={(e) => onUpdate({ name: e.target.value })}
              className="w-full bg-transparent text-base font-semibold text-white focus:outline-none"
            />
            <p className="text-[10px] uppercase tracking-wider text-slate-500">{meta.label}</p>
          </div>
        </div>
        {canRemove && onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="rounded-lg p-1.5 text-slate-600 hover:text-rose-400"
            aria-label="Удалить сценарий"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {highlight === "winner" && (
        <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <Trophy className="h-3.5 w-3.5" />
          Лучший итоговый капитал
        </p>
      )}
      {highlight === "loser" && (
        <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-rose-400">
          <TrendingDown className="h-3.5 w-3.5" />
          Самый низкий итог
        </p>
      )}

      <div className="mt-4 flex-1">
        {scenario.params.type === "deposit" && (
          <p className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-3 py-3 text-xs leading-relaxed text-slate-500">
            Весь свободный капитал размещается на вклад по базовой ставке из глобальных настроек.
            Дополнительных параметров не требуется.
          </p>
        )}
        {scenario.params.type === "real_estate" && renderRealEstateFields(scenario.params)}
        {scenario.params.type === "vehicle" && renderVehicleFields(scenario.params)}
      </div>

      <div className="mt-5 border-t border-slate-800 pt-4">
        <p className="text-[10px] uppercase tracking-wider text-slate-500">
          Итог через {horizonYears} {horizonYears === 1 ? "год" : horizonYears < 5 ? "года" : "лет"}
        </p>
        <p
          className="mt-1 font-mono text-2xl font-bold tracking-tight"
          style={{ color: meta.color }}
        >
          {formatRub(result.netWealth)}
        </p>
        <p className="mt-1 font-mono text-sm text-violet-300">
          IRR {result.irrPercent.toFixed(1)}%
        </p>
        <div className="mt-3">
          <ScenarioWealthChart wealthByYear={result.wealthByYear} color={meta.color} />
        </div>
      </div>
    </article>
  );
}
