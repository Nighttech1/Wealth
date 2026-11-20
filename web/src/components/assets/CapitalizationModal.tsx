import { useState } from "react";
import { createPortal } from "react-dom";
import { TrendingUp, X } from "lucide-react";
import { MoneyInput } from "../ui/MoneyInput";
import {
  applyCapitalizationWithCanonical,
  createCapitalizationBinding,
  type CapitalizationBinding,
  type CapitalizationInput,
} from "../../utils/capitalizationPlan";
import type { GoalPeriodGranularity } from "../../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../../types/assetPortfolio";

interface CapitalizationModalProps {
  open: boolean;
  onClose: () => void;
  rows: PortfolioValueRow[];
  granularity: GoalPeriodGranularity;
  onApply: (rows: PortfolioValueRow[], binding: CapitalizationBinding) => void;
}

export function CapitalizationModal({
  open,
  onClose,
  rows,
  granularity,
  onApply,
}: CapitalizationModalProps) {
  const [initialDeposit, setInitialDeposit] = useState(0);
  const [monthlyDeposit, setMonthlyDeposit] = useState(0);
  const [annualPercent, setAnnualPercent] = useState(12);
  const [termValue, setTermValue] = useState(12);
  const [termUnit, setTermUnit] = useState<"months" | "years">("years");
  const [reinvestGrowth, setReinvestGrowth] = useState(true);

  if (!open) return null;

  const termMonths = termUnit === "years" ? termValue * 12 : termValue;

  const handleApply = () => {
    const input: CapitalizationInput = {
      initialDeposit,
      monthlyDeposit,
      annualPercent,
      termMonths: Math.max(1, termMonths),
      reinvestGrowth,
    };
    const { rows: next, canonicalMonthlyRows } = applyCapitalizationWithCanonical(
      rows,
      granularity,
      input,
    );
    const binding = createCapitalizationBinding(input, canonicalMonthlyRows);
    onApply(next, binding);
    onClose();
  };

  const modal = (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4" role="dialog" aria-modal>
      <button type="button" className="absolute inset-0 bg-black/75 backdrop-blur-md" onClick={onClose} />
      <div className="glass-card relative z-10 w-full max-w-md p-6 shadow-glow">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-cyan-400">
              <TrendingUp className="h-5 w-5" />
              <h3 className="text-lg font-semibold text-white">Капитализация</h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Заполнит план стоимости и пополнений от текущего месяца. При нехватке строк добавит новые.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:text-cyan-400">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4">
          <label className="block">
            <span className="text-xs text-slate-400">Начальная сумма пополнения, ₽</span>
            <MoneyInput
              value={initialDeposit || ""}
              onValueChange={setInitialDeposit}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-right font-mono text-sm text-slate-200"
            />
          </label>

          <label className="block">
            <span className="text-xs text-slate-400">Ежемесячное пополнение, ₽</span>
            <MoneyInput
              value={monthlyDeposit || ""}
              onValueChange={setMonthlyDeposit}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-right font-mono text-sm text-slate-200"
            />
          </label>

          <label className="block">
            <span className="text-xs text-slate-400">Годовая прибыль, %</span>
            <input
              type="number"
              min={0}
              step={0.1}
              value={annualPercent}
              onChange={(e) => setAnnualPercent(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-right font-mono text-sm text-slate-200"
            />
          </label>

          <div>
            <span className="text-xs text-slate-400">Срок</span>
            <div className="mt-1 flex gap-2">
              <input
                type="number"
                min={1}
                value={termValue}
                onChange={(e) => setTermValue(Math.max(1, Number(e.target.value) || 1))}
                className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-right font-mono text-sm text-slate-200"
              />
              <select
                value={termUnit}
                onChange={(e) => setTermUnit(e.target.value as "months" | "years")}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
              >
                <option value="months">месяцев</option>
                <option value="years">лет</option>
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/50 px-4 py-3">
            <div>
              <p className="text-sm text-slate-200">Реинвестировать прирост</p>
              <p className="text-[11px] text-slate-500">
                Прибыль от капитализации снова идёт в депозит и участвует в начислении %
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={reinvestGrowth}
              onClick={() => setReinvestGrowth((v) => !v)}
              className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                reinvestGrowth ? "bg-cyan-500/40" : "bg-slate-700"
              }`}
            >
              <span
                className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${
                  reinvestGrowth ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </label>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-400 hover:text-slate-200"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="rounded-lg bg-cyan-500/20 px-4 py-2 text-sm font-medium text-cyan-300 hover:bg-cyan-500/30"
          >
            Заполнить план
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
