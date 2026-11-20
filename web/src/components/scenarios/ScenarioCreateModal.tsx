import { useState } from "react";
import { X } from "lucide-react";
import { useScenario } from "../../context/ScenarioContext";
import { scenariosApi } from "../../services/scenariosApi";

interface ScenarioCreateModalProps {
  open: boolean;
  onClose: () => void;
}

export function ScenarioCreateModal({ open, onClose }: ScenarioCreateModalProps) {
  const { createFromText } = useScenario();
  const [name, setName] = useState("Сценарий 1");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [bullets, setBullets] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleCreate = async () => {
    const trimmed = text.trim();
    if (trimmed.length < 3 || !name.trim()) {
      setError("Введите название и условие (от 3 символов)");
      return;
    }
    setBusy(true);
    setError(null);
    setBullets([]);
    try {
      const created = await createFromText(name.trim(), trimmed);
      const summary = await scenariosApi.summary(created.id);
      setBullets(summary.bullets);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось создать сценарий");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal
      aria-labelledby="scenario-modal-title"
    >
      <div className="glass-card w-full max-w-lg border border-slate-700/80 p-6 shadow-glow">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id="scenario-modal-title" className="text-lg font-semibold text-white">
            Сценарий «Что если»
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:text-slate-300"
            aria-label="Закрыть"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <label className="block text-xs font-mono uppercase tracking-wider text-slate-500">
          Название
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-sm text-white focus:border-cyan-500/50 focus:outline-none"
          />
        </label>

        <label className="mt-4 block text-xs font-mono uppercase tracking-wider text-slate-500">
          Условие
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            placeholder="Например: удвоить расходы с июня 2026"
            className="mt-1 w-full resize-none rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-sm text-white focus:border-cyan-500/50 focus:outline-none"
          />
        </label>

        {error && <p className="mt-3 text-sm text-rose-400">{error}</p>}

        {bullets.length > 0 && (
          <div className="mt-4 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-4">
            <p className="font-mono text-xs uppercase tracking-wider text-cyan-400/90">
              ИИ-сводка
            </p>
            <ul className="mt-2 space-y-2 text-sm text-slate-300">
              {bullets.map((b) => (
                <li key={b} className="flex gap-2">
                  <span className="text-cyan-400">•</span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-400 hover:text-white"
          >
            {bullets.length ? "Закрыть" : "Отмена"}
          </button>
          {bullets.length === 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreate()}
              className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-sm font-medium text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              {busy ? "Создаём…" : "Создать"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
