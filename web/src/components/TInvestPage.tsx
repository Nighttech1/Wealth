import { useEffect, useState } from "react";
import type { FormEvent } from "react";

type Account = {name: string; total: string | number; currency: string; synced_at: string};
type Movement = {account_id: string; operation_id: string; account: string; occurred_at: string; name: string; ticker: string; amount: number | string | null; currency: string | null};
type Overview = {connected: boolean; last_sync: string | null; error: string | null; accounts: Account[]; items: Movement[]; has_more: boolean};
const base = "/api/v1/director/tinvest";
const date = (v: string) => new Date(v).toLocaleString("ru-RU", {timeZone: "Europe/Moscow", dateStyle: "short", timeStyle: "short"});
const money = (v: string | number, currency: string) => Number(v).toLocaleString("ru-RU", {maximumFractionDigits: 9}) + " " + currency.toUpperCase();
const button = "min-h-11 rounded-md border border-slate-600 px-4 text-cyan-300 disabled:opacity-50";

export function TInvestPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const r = await fetch(base + "/overview?offset=" + offset, {cache: "no-store", signal: controller.signal});
        if (!r.ok) throw Error();
        const next: Overview = await r.json();
        if (!controller.signal.aborted) { setData(next); setLoadError(""); }
      } catch {
        if (!controller.signal.aborted) setLoadError("Не удалось загрузить данные Wealth.");
      }
    }
    void load();
    const timer = window.setInterval(load, 20000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [offset, version]);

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
      setToken(""); setOffset(0); setVersion(v => v + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Ошибка связи."); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 text-slate-100">
    <a href="/transactions" className="text-cyan-300 underline">История операций</a>
    <h1 className="text-2xl font-semibold">Т-Инвестиции</h1>
    {loadError && <p role="alert">{loadError}</p>}
    {error && <p role="alert">{error}</p>}
    {!data && !loadError && <p role="status">Загрузка…</p>}
    {data && <>
      {data.connected ? <section className="space-y-2">
        <p role="status">{data.last_sync ? "Обновлено " + date(data.last_sync) + " МСК" : "Подключено. Ожидаем первую синхронизацию…"}</p>
        {data.error && <p role="alert">{data.error} Wealth повторит запрос автоматически.</p>}
        <button className={button} disabled={busy} onClick={e => void changeConnection(e, true)}>Отключить импорт</button>
      </section> : <form className="space-y-3" onSubmit={changeConnection}>
        <p>В личном кабинете Т‑Инвестиций выпусти токен «Только для чтения» для нужных счетов. Wealth загрузит операции за 90 дней и будет обновлять данные каждый час.</p>
        <label className="block">Токен только для чтения
          <input type="password" autoComplete="off" spellCheck={false} required maxLength={512} value={token} onChange={e => setToken(e.target.value)}
            className="mt-1 block w-full rounded border border-slate-600 bg-slate-900 p-2" /></label>
        <button className={button} disabled={busy || !token.trim()}>Подключить</button>
      </form>}
      {data.accounts.length > 0 && <section><h2 className="text-lg font-semibold">Стоимость портфелей</h2>
        <ul>{data.accounts.map((a,i) => <li key={i} className="border-b border-slate-800 py-2">{a.name} · <strong>{money(a.total,a.currency)}</strong><br/><small>На {date(a.synced_at)} МСК</small></li>)}</ul></section>}
      {(data.last_sync || data.items.length > 0 || offset > 0) && <section><h2 className="text-lg font-semibold">Движения по счетам</h2>
        {data.items.length === 0 && <p>За выбранный период операций нет.</p>}
        <ul>{data.items.map(m => <li key={m.account_id + ":" + m.operation_id} className="space-y-1 border-b border-slate-800 py-3">
          <p>{m.name}{m.ticker && " · " + m.ticker}</p><p className="text-sm text-slate-400">{date(m.occurred_at)} МСК · {m.account}</p>
          {m.amount !== null && m.currency && <strong>{money(m.amount, m.currency)}</strong>}
        </li>)}</ul>
        <div className="mt-3 flex gap-2">{offset > 0 && <button className={button} onClick={() => setOffset(v => Math.max(0,v-50))}>Назад</button>}
          {data.has_more && <button className={button} onClick={() => setOffset(v => v+50)}>Далее</button>}</div>
      </section>}
    </>}
  </main>;
}
