import { useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  Clock,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { ScheduledTransaction } from "../../types/budget";
import { formatRub } from "../../utils/format";
import { DragScrollArea } from "../ui/DragScrollArea";
import { UpcomingTransactionEditModal } from "./UpcomingTransactionEditModal";

interface UpcomingTransactionsProps {
  items: ScheduledTransaction[];
  onChange: (items: ScheduledTransaction[]) => void;
  onRemove: (id: string) => void;
}

export function formatDaysUntilLabel(days: number): string {
  if (days === 0) return "сегодня";
  if (days === 1) return "через 1 день";
  if (days >= 2 && days <= 4) return `через ${days} дня`;
  return `через ${days} дней`;
}

export function UpcomingTransactions({
  items,
  onChange,
  onRemove,
}: UpcomingTransactionsProps) {
  const [editing, setEditing] = useState<ScheduledTransaction | null>(null);

  const openCreate = () => {
    setEditing({
      id: `tx-${Date.now()}`,
      title: "Новая операция",
      amount: -10_000,
      daysUntil: 7,
      type: "expense",
    });
  };

  const saveTransaction = (tx: ScheduledTransaction) => {
    const exists = items.some((item) => item.id === tx.id);
    onChange(exists ? items.map((item) => (item.id === tx.id ? tx : item)) : [...items, tx]);
  };

  return (
    <>
      <aside
        className="glass-card flex h-full flex-col p-5 md:p-6"
        aria-label="Запланированные операции"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-cyan-400" aria-hidden />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Запланировано
            </h2>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20"
          >
            <Plus className="h-3.5 w-3.5" />
            Добавить
          </button>
        </div>

        <DragScrollArea axis="y" role="list" className="mt-4 min-h-0 flex-1 space-y-3">
          {items.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/40 px-4 py-8 text-center text-sm text-slate-500">
              Нет запланированных операций. Нажмите «Добавить».
            </p>
          ) : (
            items.map((tx) => (
              <ScheduledCard
                key={tx.id}
                transaction={tx}
                onEdit={() => setEditing({ ...tx })}
                onRemove={() => onRemove(tx.id)}
              />
            ))
          )}
        </DragScrollArea>
      </aside>

      <UpcomingTransactionEditModal
        open={editing !== null}
        transaction={editing}
        onClose={() => setEditing(null)}
        onSave={saveTransaction}
      />
    </>
  );
}

function ScheduledCard({
  transaction: tx,
  onEdit,
  onRemove,
}: {
  transaction: ScheduledTransaction;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const isIncome = tx.type === "income";
  const accent = isIncome
    ? "border-emerald-500/25 bg-emerald-500/5 hover:border-emerald-500/40"
    : "border-rose-500/25 bg-rose-500/5 hover:border-rose-500/40";
  const valueClass = isIncome ? "text-emerald-400" : "text-rose-400";
  const Icon = isIncome ? ArrowUpRight : ArrowDownRight;

  return (
    <article
      role="listitem"
      className={`group flex items-stretch gap-2 rounded-2xl border p-4 transition hover:scale-[1.01] ${accent}`}
    >
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500">{isIncome ? "Доход" : "Расход"}</p>
        <p className="mt-1 truncate text-sm font-medium text-slate-200">{tx.title}</p>
        <p className={`mt-2 flex items-center gap-2 font-mono text-xl ${valueClass}`}>
          <Icon className="h-4 w-4 shrink-0" aria-hidden />
          {isIncome ? "+" : "−"}
          {formatRub(Math.abs(tx.amount))}
        </p>
        <p className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500">
          <Clock className="h-3 w-3" aria-hidden />
          {formatDaysUntilLabel(tx.daysUntil)}
        </p>
      </div>

      <div className="flex shrink-0 flex-col justify-center gap-2">
        <button
          type="button"
          onClick={onEdit}
          className="rounded-xl border border-slate-700/80 bg-slate-950/50 p-2 text-slate-400 transition hover:border-cyan-500/40 hover:bg-cyan-500/10 hover:text-cyan-300"
          aria-label={`Редактировать «${tx.title}»`}
        >
          <Pencil className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="rounded-xl border border-slate-700/80 bg-slate-950/50 p-2 text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-400"
          aria-label={`Удалить «${tx.title}»`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </article>
  );
}
