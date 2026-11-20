import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("App render error:", error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    if (
      !window.confirm(
        "Это удалит сохранённые данные приложения в браузере (активы, бюджет, настройки). Продолжить? Сначала скачайте бэкап в Настройки → Бэкап.",
      )
    ) {
      return;
    }
    try {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith("finance-")) keys.push(key);
      }
      keys.forEach((k) => localStorage.removeItem(k));
    } catch {
      /* ignore */
    }
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#0B0E14] p-6">
          <div className="max-w-md rounded-2xl border border-rose-500/30 bg-slate-900/90 p-6 text-center">
            <h1 className="text-lg font-semibold text-white">Не удалось загрузить интерфейс</h1>
            <p className="mt-2 text-sm text-slate-400">
              Попробуйте перезагрузить страницу. Полный сброс данных — только если ошибка
              повторяется (перед этим сохраните бэкап).
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="rounded-xl bg-cyan-500/20 px-4 py-2 text-sm text-cyan-300 ring-1 ring-cyan-500/40 hover:bg-cyan-500/30"
              >
                Перезагрузить страницу
              </button>
              <button
                type="button"
                onClick={this.handleReset}
                className="rounded-xl border border-rose-500/30 px-4 py-2 text-sm text-rose-300 hover:bg-rose-500/10"
              >
                Сбросить данные браузера…
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
