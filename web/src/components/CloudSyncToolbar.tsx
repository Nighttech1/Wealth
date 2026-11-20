import { Cloud, CloudUpload, Loader2 } from "lucide-react";
import { useCloudSync, formatSyncTime } from "../context/CloudSyncContext";
import type { CloudSyncStatus } from "../services/cloudSync";

const STATUS_STYLES: Record<
  CloudSyncStatus,
  { dot: string; ring: string; title: string }
> = {
  idle: {
    dot: "bg-slate-600",
    ring: "border-slate-700",
    title: "Ожидание синхронизации",
  },
  syncing: {
    dot: "bg-amber-400 animate-pulse",
    ring: "border-amber-500/40",
    title: "Синхронизация…",
  },
  synced: {
    dot: "bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,0.7)]",
    ring: "border-emerald-400/50",
    title: "Данные на сервере",
  },
  error: {
    dot: "bg-rose-400",
    ring: "border-rose-500/40",
    title: "Ошибка синхронизации",
  },
  offline: {
    dot: "bg-slate-500",
    ring: "border-slate-600",
    title: "Сервер недоступен",
  },
};

const ICON_BTN =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border bg-slate-900/80 transition disabled:opacity-50";

export function CloudSyncToolbar() {
  const { status, lastSyncAt, statusMessage, pushToServer, pullFromServer } = useCloudSync();
  const styles = STATUS_STYLES[status];
  const timeLabel = formatSyncTime(lastSyncAt);
  const busy = status === "syncing";
  const statusTitle = [styles.title, timeLabel ? `Обновлено: ${timeLabel}` : null, statusMessage]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => void pushToServer()}
        disabled={busy}
        title="Отправить текущие данные на сервер"
        aria-label="Отправить данные на сервер"
        className={`${ICON_BTN} border-slate-700 text-slate-300 hover:border-cyan-500/40 hover:text-cyan-300`}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin text-cyan-400" aria-hidden />
        ) : (
          <CloudUpload className="h-4 w-4 text-cyan-400" aria-hidden />
        )}
      </button>

      <button
        type="button"
        onClick={() => void pullFromServer()}
        disabled={busy}
        title={statusTitle + " · Нажмите, чтобы загрузить с сервера"}
        aria-label="Загрузить данные с сервера"
        className={`${ICON_BTN} relative ${styles.ring}`}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin text-amber-400" aria-hidden />
        ) : (
          <>
            <Cloud className="h-4 w-4 text-slate-500" aria-hidden />
            <span
              className={`absolute bottom-1.5 right-1.5 h-2 w-2 rounded-full ${styles.dot}`}
              aria-hidden
            />
          </>
        )}
      </button>
    </div>
  );
}
