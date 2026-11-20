import { Plus, Sparkles } from "lucide-react";

interface EmptyStateProps {
  onAdd?: () => void;
}

export function EmptyState({ onAdd }: EmptyStateProps) {
  return (
    <section
      className="glass-card flex flex-col items-center justify-center px-6 py-16 text-center shadow-glow-sm"
      aria-label="Пустое состояние"
    >
      <div className="mb-4 rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-4">
        <Sparkles className="h-10 w-10 text-cyan-400" aria-hidden />
      </div>
      <h2 className="text-xl font-semibold text-white">Портфель пуст</h2>
      <p className="mt-2 max-w-md text-sm text-slate-400">
        Сначала создайте категорию (например «Недвижимость» или «Драгоценности»), затем добавьте
        активы внутри неё кнопкой «+» на карточке категории.
      </p>
      <button
        type="button"
        onClick={onAdd}
        disabled={!onAdd}
        className="mt-8 inline-flex items-center gap-2 rounded-xl border border-cyan-500/50 bg-cyan-500/10 px-6 py-3 text-sm font-semibold text-cyan-300 transition hover:scale-[1.02] hover:border-cyan-400 hover:bg-cyan-500/20 hover:shadow-glow-sm focus:outline-none focus:ring-2 focus:ring-cyan-500/50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus className="h-4 w-4" aria-hidden />
        Добавить категорию
      </button>
    </section>
  );
}
