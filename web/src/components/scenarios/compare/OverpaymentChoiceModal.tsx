import { createPortal } from "react-dom";
import { Scale, Timer, X } from "lucide-react";
import { formatRub } from "../../../utils/format";
import type { OverpaymentStrategy } from "../../../utils/mortgageSchedule";

export interface OverpaymentChoiceState {
  index: number;
  payment: number;
  basePayment: number;
  excess: number;
  period: string;
}

interface OverpaymentChoiceModalProps {
  state: OverpaymentChoiceState;
  onChoose: (strategy: OverpaymentStrategy) => void;
  onCancel: () => void;
}

export function OverpaymentChoiceModal({ state, onChoose, onCancel }: OverpaymentChoiceModalProps) {
  const modal = (
    <div
      className="fixed inset-0 z-[10001] flex items-center justify-center p-4"
      role="dialog"
      aria-modal
      aria-labelledby="overpayment-choice-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/80 backdrop-blur-md"
        onClick={onCancel}
        aria-label="Отмена"
      />
      <div className="glass-card relative z-10 w-full max-w-md p-6 shadow-glow">
        <button
          type="button"
          onClick={onCancel}
          className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-500 hover:text-cyan-400"
          aria-label="Закрыть"
        >
          <X className="h-5 w-5" />
        </button>

        <h3 id="overpayment-choice-title" className="pr-8 text-lg font-semibold text-white">
          Куда направить переплату?
        </h3>
        <p className="mt-2 text-sm text-slate-400">
          В {state.period} вы внесли {formatRub(state.payment)} — это больше базового платежа{" "}
          {formatRub(state.basePayment)}. Избыток: {formatRub(state.excess)}.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Как в банке: можно снизить ежемесячный платёж или сократить срок кредита.
        </p>

        <div className="mt-5 space-y-3">
          <button
            type="button"
            onClick={() => onChoose("reduce_payment")}
            className="flex w-full items-start gap-3 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-4 text-left transition hover:border-cyan-500/50 hover:bg-cyan-500/15"
          >
            <Scale className="mt-0.5 h-5 w-5 shrink-0 text-cyan-400" />
            <span>
              <span className="block text-sm font-medium text-cyan-200">Уменьшить ежемесячный платёж</span>
              <span className="mt-1 block text-xs text-slate-500">
                Срок остаётся прежним, следующие платежи станут меньше.
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChoose("reduce_term")}
            className="flex w-full items-start gap-3 rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 text-left transition hover:border-violet-500/50 hover:bg-violet-500/15"
          >
            <Timer className="mt-0.5 h-5 w-5 shrink-0 text-violet-400" />
            <span>
              <span className="block text-sm font-medium text-violet-200">Уменьшить срок кредита</span>
              <span className="mt-1 block text-xs text-slate-500">
                Платёж остаётся как в базовом графике, долг закроется раньше.
              </span>
            </span>
          </button>
        </div>

        <p className="mt-4 text-center text-xs text-slate-600">
          Нажмите ✕ или вне окна — изменение отменится.
        </p>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
