import { CloudOff } from "lucide-react";
import { useCloudSync } from "../context/CloudSyncContext";

/** Плашка, когда облако недоступно (часто — корпоративный фаервол). */
export function CloudSyncOfflineBanner() {
  const { status, statusMessage } = useCloudSync();
  if (status !== "offline" && status !== "error") return null;

  return (
    <div
      className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-center text-xs text-amber-100/90"
      role="status"
    >
      <p className="inline-flex flex-wrap items-center justify-center gap-1.5">
        <CloudOff className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden />
        <span>
          {statusMessage ??
            "Сервер синхронизации недоступен — возможно, фаервол на рабочем ПК блокирует API."}
        </span>
      </p>
    </div>
  );
}
