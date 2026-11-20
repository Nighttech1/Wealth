import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "lucide-react";
import type { ScheduledTransaction } from "../../types/budget";
import { MoneyInput } from "../ui/MoneyInput";

interface UpcomingTransactionEditModalProps {
  open: boolean;
  transaction: ScheduledTransaction | null;
  onClose: () => void;
  onSave: (transaction: ScheduledTransaction) => void;
}

export function UpcomingTransactionEditModal({
  open,
  transaction,
  onClose,
  onSave,
}: UpcomingTransactionEditModalProps) {
  const [draft, setDraft] = useState<ScheduledTransaction | null>(null);

  useEffect(() => {
    if (open && transaction) {
      setDraft({ ...transaction });
    } else {
      setDraft(null);
    }
  }, [open, transaction]);

  if (!open || !draft) return null;

  const save = () => {
    onSave(draft);
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upcoming-edit-title"
      onClick={onClose}
    >
      <div
        className="glass-card w-full max-w-md p-6 shadow-glow"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 id="upcoming-edit-title" className="text-lg font-semibold text-white">
            Редактирование операции
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-300"
            aria-label="Закрыть"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <label className="block">
            <span className="text-xs text-slate-500">Название</span>
            <input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-200 focus:border-cyan-500/50 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs text-slate-500">Тип</span>
            <select
              value={draft.type}
              onChange={(e) => {
                const type = e.target.value as "income" | "expense";
                setDraft({
                  ...draft,
                  type,
                  amount: type === "expense" ? -Math.abs(draft.amount) : Math.abs(draft.amount),
                });
              }}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-200 focus:border-cyan-500/50 focus:outline-none"
            >
              <option value="income">Доход</option>
              <option value="expense">Расход</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs text-slate-500">Сумма, ₽</span>
            <MoneyInput
              value={Math.abs(draft.amount)}
              onValueChange={(n) =>
                setDraft({
                  ...draft,
                  amount: draft.type === "expense" ? -Math.abs(n) : Math.abs(n),
                })
              }
              className="input-money mt-1 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-right font-mono text-sm text-slate-200 focus:border-cyan-500/50 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs text-slate-500">Через сколько дней</span>
            <input
              type="number"
              min={0}
              value={draft.daysUntil}
              onChange={(e) =>
                setDraft({ ...draft, daysUntil: Number(e.target.value) || 0 })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-200 focus:border-cyan-500/50 focus:outline-none"
            />
          </label>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-400 hover:bg-slate-800"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={save}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-500/20 px-4 py-2 text-sm font-medium text-cyan-300 hover:bg-cyan-500/30"
          >
            <Check className="h-4 w-4" />
            Сохранить
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
