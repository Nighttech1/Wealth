import { useState } from "react";
import { TInvestConnection, investmentDate as date, useInvestmentData } from "./TInvestConnection";
import type { ConnectionStatus } from "./TInvestConnection";

type Account = {name: string; total: string | number; currency: string; synced_at: string};
type Movement = {account_id: string; operation_id: string; account: string; occurred_at: string; name: string; ticker: string; amount: number | string | null; currency: string | null};
type Overview = ConnectionStatus & { accounts: Account[]; items: Movement[]; has_more: boolean};
const money = (v: string | number, currency: string) => Number(v).toLocaleString("ru-RU", {maximumFractionDigits: 9}) + " " + currency.toUpperCase();
const button = "min-h-11 rounded-md border border-slate-600 px-4 text-cyan-300 disabled:opacity-50";

export function TInvestPage() {
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const {data, loadError} = useInvestmentData<Overview>("/overview?offset=" + offset, version);

  return <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 text-slate-100">
    <a href="/transactions" className="text-cyan-300 underline">История операций</a>
    <h1 className="text-2xl font-semibold">Т-Инвестиции</h1>
    {loadError && <p role="alert">{loadError}</p>}
    {!data && !loadError && <p role="status">Загрузка…</p>}
    {data && <>
      <TInvestConnection data={data} onChanged={() => { setOffset(0); setVersion(v => v + 1); }} />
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
