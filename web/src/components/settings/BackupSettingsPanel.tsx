import { useRef, useState } from "react";
import { Database, Download, FolderOpen, Upload } from "lucide-react";
import { useAppRestore } from "../../context/AppRestoreContext";
import {
  createBackupBundle,
  downloadBackupBundle,
  formatBackupTimestamp,
  getBackupFromHistory,
  loadAutoBackupInterval,
  loadBackupHistory,
  parseBackupFile,
  pushBackupToHistory,
  saveAutoBackupInterval,
  type AutoBackupInterval,
} from "../../services/appBackup";
import { BackupHistoryModal } from "./BackupHistoryModal";

const INTERVAL_OPTIONS: { id: AutoBackupInterval; label: string }[] = [
  { id: "off", label: "Выключено" },
  { id: "daily", label: "Раз в сутки" },
  { id: "weekly", label: "Раз в неделю" },
];

export function BackupSettingsPanel() {
  const { restoreFromBundle } = useAppRestore();
  const [interval, setIntervalState] = useState<AutoBackupInterval>(loadAutoBackupInterval);
  const [history, setHistory] = useState(() => loadBackupHistory());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshHistory = () => setHistory(loadBackupHistory());

  const handleInterval = (value: AutoBackupInterval) => {
    setIntervalState(value);
    saveAutoBackupInterval(value);
    setStatus(`Автобэкап: ${INTERVAL_OPTIONS.find((o) => o.id === value)?.label}`);
  };

  const handleManualBackup = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const bundle = await createBackupBundle(true);
      pushBackupToHistory(bundle);
      downloadBackupBundle(bundle);
      refreshHistory();
      setStatus(`Резервная копия сохранена (${formatBackupTimestamp(bundle.exportedAt)})`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Ошибка бэкапа");
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFromHistory = (index: number) => {
    const item = history[index];
    if (!item) return;
    if (
      !window.confirm(
        `Восстановить данные из копии от ${formatBackupTimestamp(item.exportedAt)}? Текущие несохранённые изменения будут перезаписаны.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const bundle = getBackupFromHistory(index);
      restoreFromBundle(bundle);
      refreshHistory();
      setIntervalState(loadAutoBackupInterval());
      setHistoryOpen(false);
      setStatus(`Данные восстановлены из копии ${formatBackupTimestamp(bundle.exportedAt)}. Все разделы обновлены.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Ошибка восстановления");
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (file: File) => {
    if (
      !window.confirm(
        "Восстановить данные из файла? Текущие несохранённые изменения будут перезаписаны.",
      )
    ) {
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const bundle = await parseBackupFile(file);
      restoreFromBundle(bundle);
      refreshHistory();
      setIntervalState(loadAutoBackupInterval());
      setStatus(`Данные восстановлены из файла (${formatBackupTimestamp(bundle.exportedAt)}). Все разделы обновлены.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Ошибка восстановления");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass-card mt-6 p-6 shadow-glow-sm md:p-8">
      <div className="flex items-center gap-2">
        <Database className="h-5 w-5 text-cyan-400" />
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Резервное копирование
        </h2>
      </div>
      <p className="mt-2 text-sm text-slate-500">
        Основные данные хранятся в браузере (ключи{" "}
        <code className="text-cyan-400/80">finance-*</code>) и автоматически дублируются на сервере
        (PostgreSQL), если API доступен. С другого телефона или браузера подтягивается актуальная
        версия. Демо-заглушки подставляются только до первого вашего сохранения. JSON-бэкап — доп.
        страховка.
      </p>

      <div className="mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-sm text-slate-400">
        <p className="text-emerald-300/90">Ваши данные в безопасности</p>
        <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-slate-500">
          <li>Перезапуск сайта или обновление кода — ваши таблицы не перезаписываются</li>
          <li>Изменения сохраняются в браузере и через несколько секунд уходят на сервер</li>
          <li>Вход с другого устройства — подгрузка последней версии с PostgreSQL</li>
          <li>Сброс только вручную: «Сбросить данные» или «Восстановить» из файла бэкапа</li>
        </ul>
      </div>

      <div className="mt-6 space-y-3">
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
          Частота автобэкапа (в браузере)
        </p>
        <div className="flex flex-wrap gap-2">
          {INTERVAL_OPTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleInterval(id)}
              className={`rounded-lg border px-3 py-2 text-sm transition ${
                interval === id
                  ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-300"
                  : "border-slate-800 text-slate-400 hover:border-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={handleManualBackup}
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          Скачать бэкап
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            refreshHistory();
            setHistoryOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
        >
          <FolderOpen className="h-4 w-4" />
          История бэкапов ({history.length}/5)
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-sm text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
        >
          <Upload className="h-4 w-4" />
          Загрузить бэкап
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleRestoreFile(file);
            e.target.value = "";
          }}
        />
      </div>

      {status && (
        <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950/50 px-4 py-3 text-sm text-slate-400">
          {status}
        </p>
      )}

      <BackupHistoryModal
        open={historyOpen}
        history={history}
        busy={busy}
        onClose={() => setHistoryOpen(false)}
        onRestore={handleRestoreFromHistory}
      />
    </section>
  );
}
