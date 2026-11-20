import { createPortal } from "react-dom";
import { History, X } from "lucide-react";
import { formatBackupTimestamp, type AppBackupBundle } from "../../services/appBackup";

interface BackupHistoryModalProps {
  open: boolean;
  history: AppBackupBundle[];
  busy: boolean;
  onClose: () => void;
  onRestore: (index: number) => void;
}

export function BackupHistoryModal({
  open,
  history,
  busy,
  onClose,
  onRestore,
}: BackupHistoryModalProps) {
  if (!open) return null;

  const modal = (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4"
      role="dialog"
      aria-modal
      aria-labelledby="backup-history-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/75 backdrop-blur-md"
        onClick={onClose}
        aria-label="Закрыть"
      />
      <div className="glass-card relative z-10 w-full max-w-lg p-6 shadow-glow">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-500 hover:text-cyan-400"
          aria-label="Закрыть"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 pr-8 text-cyan-400">
          <History className="h-5 w-5" />
          <h3 id="backup-history-title" className="text-lg font-semibold text-white">
            Последние резервные копии
          </h3>
        </div>
        <p className="mt-2 text-sm text-slate-500">
          До 5 последних снимков с датой и временем. Восстановление сразу обновит все разделы
          приложения без перезагрузки страницы.
        </p>

        {history.length === 0 ? (
          <p className="mt-6 rounded-xl border border-slate-800 bg-slate-950/40 px-4 py-6 text-center text-sm text-slate-600">
            Пока нет сохранённых копий. Нажмите «Скачать бэкап» или дождитесь автобэкапа.
          </p>
        ) : (
          <ul className="mt-5 max-h-[min(420px,60vh)] space-y-2 overflow-y-auto">
            {history.map((item, index) => (
              <li
                key={`${item.exportedAt}-${index}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/40 px-4 py-3"
              >
                <div>
                  <p className="font-mono text-sm text-slate-200">
                    {formatBackupTimestamp(item.exportedAt)}
                  </p>
                  <p className="text-xs text-slate-600">
                    {Object.keys(item.localStorage ?? {}).length} ключей данных
                    {item.database ? " · снимок базы" : ""}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRestore(index)}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                >
                  Восстановить
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
