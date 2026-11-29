import { useMemo, useState, useEffect } from "react";
import { GitCompare, Plus, Trash2 } from "lucide-react";
import { ForecastWorkspace } from "./ForecastWorkspace";
import { PurchasePreview } from "./PurchasePreview";
import { Link } from "react-router-dom";
import { useAppRestore } from "../../context/AppRestoreContext";
import {
  createAndSaveSession,
  deleteComparisonSession,
  loadComparisonSessions,
} from "../../utils/comparisonSessionStore";

function formatSessionDate(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ScenariosCompareDashboard() {
  const { restoreGeneration } = useAppRestore();
  const [sessions, setSessions] = useState(() => loadComparisonSessions());
  const [newName, setNewName] = useState("");

  useEffect(() => {
    if (restoreGeneration === 0) return;
    setSessions(loadComparisonSessions());
  }, [restoreGeneration]);

  const refresh = () => setSessions(loadComparisonSessions());

  const handleCreate = () => {
    const name = newName.trim() || `Сравнение ${sessions.length + 1}`;
    createAndSaveSession(name);
    setNewName("");
    refresh();
  };

  const handleDelete = (id: string, name: string) => {
    if (!window.confirm(`Удалить сравнение «${name}»?`)) return;
    deleteComparisonSession(id);
    refresh();
  };

  const sorted = useMemo(
    () => [...sessions].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
    [sessions],
  );

  return (
    <main className="mx-auto max-w-[90rem] px-4 py-6 md:px-8 md:py-10">
      <header className="glass-card border border-slate-800/80 p-6 shadow-glow md:p-8">
        <div className="flex items-start gap-3">
          <GitCompare className="h-8 w-8 shrink-0 text-cyan-400" aria-hidden />
          <div>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-white md:text-4xl">
              Прогноз
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">
              Сравни даты покупки и условия кредита по чистому капиталу, долгу и остаткам каждого портфеля.
            </p>
          </div>
        </div>
      </header>
      <ForecastWorkspace />
      <PurchasePreview />

      <section className="glass-card mt-6 border border-slate-800/80 p-5 shadow-glow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Ручное сравнение вклада, квартиры и автомобиля
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Название, например: Квартира vs вклад"
            className="min-w-[240px] flex-1 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5 text-sm text-slate-200 focus:border-cyan-500/50 focus:outline-none"
            onKeyDown={(e) => e.key === "Enter" && handleCreate()}
          />
          <button
            type="button"
            onClick={handleCreate}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-sm text-cyan-300 hover:bg-cyan-500/20"
          >
            <Plus className="h-4 w-4" />
            Создать
          </button>
        </div>
      </section>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((session) => (
          <article
            key={session.id}
            className="glass-card group relative border border-slate-800/80 p-5 shadow-glow-sm transition hover:border-cyan-500/30"
          >
            <Link to={`/scenarios/compare/${session.id}`} className="block">
              <h3 className="text-lg font-semibold text-white group-hover:text-cyan-300">
                {session.name}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {session.scenarios.length} вариант(ов) · обновлено {formatSessionDate(session.updatedAt)}
              </p>
              <p className="mt-2 text-xs text-slate-600">
                Создано {formatSessionDate(session.createdAt)}
              </p>
            </Link>
            <button
              type="button"
              onClick={() => handleDelete(session.id, session.name)}
              className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-600 opacity-0 transition hover:bg-rose-500/10 hover:text-rose-400 group-hover:opacity-100"
              title="Удалить"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </article>
        ))}
      </div>

      {sorted.length === 0 && (
        <p className="mt-8 text-center text-sm text-slate-500">
          Пока нет сохранённых сравнений. Создайте первое выше.
        </p>
      )}
    </main>
  );
}
