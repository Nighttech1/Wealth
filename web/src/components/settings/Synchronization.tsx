import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { useSynchronization } from "../../context/SynchronizationContext";

export function LastSynchronization() {
  const {schedule,error} = useSynchronization();
  const date = schedule?.last_success;
  return <div className="text-right text-xs text-slate-400" data-testid="last-synchronization">
    <span className="inline-flex items-center gap-1.5" title="Последняя синхронизация · московское время">
      <RefreshCw aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      <span className="sr-only">Последняя синхронизация брокера и курсов по московскому времени</span>
      <span aria-hidden="true">Брокер и курсы · </span>
    {date ? <time dateTime={date} className="text-slate-200">{new Date(date).toLocaleString("ru-RU",{
      day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Europe/Moscow"})}</time>
      : <span>{schedule ? "Ожидается первое обновление" : error ? "Статус недоступен" : "Загрузка…"}</span>}
    </span>
    {schedule?.error && <p className="text-amber-300">Повтор через 5 мин · {schedule.error}</p>}
    {error && <p className="text-amber-300">{error}</p>}
  </div>;
}

export function SynchronizationSettings() {
  const {schedule,save,error} = useSynchronization();
  const [draft,setDraft] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  return <section id="synchronization" className="glass-card mt-4 p-5 md:p-6">
    <h2 className="text-xl font-semibold">Синхронизация</h2>
    <p className="mt-2 text-sm text-slate-400">Сервер обновляет брокерские счета и курсы по расписанию. SMS учитываются по мере доставки с телефона. Открытый Wealth также сверяет изменения бюджета, целей и активов.</p>
    <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={async e=>{
      e.preventDefault(); setBusy(true); setMessage("");
      try {await save(Number(draft)); setDraft(null); setMessage("Интервал сохранён");}
      catch {setMessage("Не удалось сохранить интервал.");} finally {setBusy(false);}
    }}>
      <label className="grid gap-1 text-sm">Интервал в минутах
        <input type="number" min={15} max={1440} step={1} required disabled={!schedule || busy}
          value={draft ?? schedule?.interval_minutes ?? ""} onChange={e=>{setDraft(e.target.value);setMessage("");}}
          className="min-h-11 rounded-lg border border-slate-700 bg-slate-950 px-3"/>
      </label>
      <button disabled={busy || !schedule || draft===null || Number(draft)===schedule.interval_minutes}
        className="min-h-11 rounded-lg bg-cyan-300 px-4 font-semibold text-slate-950 disabled:opacity-40">Сохранить интервал</button>
    </form><p role="status" className="mt-2 text-sm">{message || error}</p>
  </section>;
}
