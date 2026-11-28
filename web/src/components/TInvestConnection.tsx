import { useEffect, useState } from "react";
import type { FormEvent } from "react";

export type ConnectionStatus = {connected: boolean; last_sync: string | null; error: string | null};
const base = "/api/v1/director/tinvest";
export const investmentDate = (v: string) => new Date(v).toLocaleString("ru-RU", {timeZone: "Europe/Moscow", dateStyle: "short", timeStyle: "short"});
const button = "min-h-11 rounded-md border border-slate-600 px-4 text-cyan-300 disabled:opacity-50";

export function useInvestmentData<T>(resource: string, version: number) {
  const [data, setData] = useState<T | null>(null);
  const [loadedResource, setLoadedResource] = useState("");
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let pending: AbortController | undefined;
    async function load() {
      pending?.abort();
      const request = new AbortController();
      pending = request;
      try {
        const r = await fetch(base + resource, {cache: "no-store", signal: request.signal});
        if (!r.ok) throw Error();
        const next: T = await r.json();
        if (!request.signal.aborted) { setData(next); setLoadedResource(resource); setLoadError(""); }
      } catch {
        if (!request.signal.aborted) setLoadError("Не удалось загрузить данные Wealth.");
      }
    }
    void load();
    const timer = window.setInterval(load, 20000);
    return () => { pending?.abort(); window.clearInterval(timer); };
  }, [resource, version]);
  return {data, loadError, pending: loadedResource !== resource};
}

export function TInvestConnection({data, onChanged}: {data: ConnectionStatus; onChanged: () => void}) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function changeConnection(event: FormEvent, remove = false) {
    event.preventDefault();
    if (remove && !window.confirm("Остановить импорт и удалить токен из Wealth? История сохранится.")) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(base + "/connect", remove ? {method: "DELETE"} : {
        method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({token: token.trim()})
      });
      if (!r.ok) {
        const detail = (await r.json()).detail;
        throw Error(typeof detail === "string" ? detail : "Не удалось изменить подключение.");
      }
      setToken(""); onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : "Ошибка связи."); }
    finally { setBusy(false); }
  }

  return <>
    {error && <p role="alert">{error}</p>}
      {data.connected ? <section className="space-y-2">
        <p role="status">{data.last_sync ? "Обновлено " + investmentDate(data.last_sync) + " МСК" : "Подключено. Ожидаем первую синхронизацию…"}</p>
        {data.error && <p role="alert">{data.error} Wealth повторит запрос автоматически.</p>}
        <button className={button} disabled={busy} onClick={e => void changeConnection(e, true)}>Отключить импорт</button>
      </section> : <form className="space-y-3" onSubmit={changeConnection}>
        <p>Выпусти токен «Только для чтения» для нужных брокерских счетов в <a className="text-cyan-300 underline" href="https://www.tbank.ru/invest/settings/api/" target="_blank" rel="noreferrer">настройках Т‑Инвестиций</a>. Wealth загрузит операции за 90 дней, затем будет обновлять их с интервалом из настроек синхронизации.</p>
        <label className="block">Токен только для чтения
          <input type="password" autoComplete="off" spellCheck={false} required maxLength={512} value={token} onChange={e => setToken(e.target.value)}
            className="mt-1 block w-full rounded border border-slate-600 bg-slate-900 p-2" /></label>
        <button className={button} disabled={busy || !token.trim()}>Подключить</button>
      </form>}
  </>;
}

export function TInvestSettings() {
  const [version, setVersion] = useState(0);
  const {data, loadError} = useInvestmentData<ConnectionStatus>("/status", version);
  return <>
    {loadError && <p role="alert">{loadError}</p>}
    {!data && !loadError && <p role="status">Проверяем подключение…</p>}
    {data && <TInvestConnection data={data} onChanged={() => setVersion(v => v + 1)} />}
  </>;
}
