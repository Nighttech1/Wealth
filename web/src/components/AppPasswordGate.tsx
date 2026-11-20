import { FormEvent, useState } from "react";
import { LockKeyhole } from "lucide-react";
import {
  isAccessPasswordValid,
  unlockAppAccess,
} from "../utils/appAccessGate";

type Props = {
  onUnlock: () => void;
};

export function AppPasswordGate({ onUnlock }: Props) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    if (isAccessPasswordValid(password)) {
      unlockAppAccess();
      onUnlock();
      return;
    }

    setError("Неверный пароль. Попробуйте ещё раз.");
    setSubmitting(false);
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="glass-card w-full max-w-md p-8 shadow-glow-sm">
        <div className="mb-6 flex items-center gap-3 text-cyan-400">
          <LockKeyhole className="h-7 w-7" aria-hidden />
          <div>
            <h1 className="text-xl font-semibold text-white">Wealth Symmetry</h1>
            <p className="text-sm text-slate-500">Введите пароль для входа</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="mb-2 block text-xs uppercase tracking-wider text-slate-500">Пароль</span>
            <input
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 outline-none ring-cyan-500/30 focus:border-cyan-500/50 focus:ring-2"
              placeholder="Пароль доступа"
            />
          </label>

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !password.trim()}
            className="w-full rounded-xl bg-cyan-600/90 py-3 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-50"
          >
            Войти
          </button>
        </form>
      </div>
    </div>
  );
}
