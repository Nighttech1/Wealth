import { useState } from "react";
import { useValuation } from "../context/ValuationContext";
import { TInvestConnection, investmentDate as date, useInvestmentData } from "./TInvestConnection";
import type { ConnectionStatus } from "./TInvestConnection";

import { HistoryFilters, HistoryPages, useHistoryQuery } from "./HistoryFilters";
import type { Choice } from "./HistoryFilters";

type Account = {name: string; total: string | number; currency: string; synced_at: string};
type Movement = {account_id: string; operation_id: string; account: string; occurred_at: string; name: string; ticker: string; amount: number | string | null; currency: string | null};
type Overview = ConnectionStatus & { accounts: Account[]; items: Movement[]; filter_accounts: Choice[]; types: Choice[]; currencies: string[]; has_more: boolean};
const movementAmount = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 9});

export function TInvestPage() {
  const fx = useValuation();
  const history = useHistoryQuery();
  const [version, setVersion] = useState(0);
  const {data, loadError, pending} = useInvestmentData<Overview>("/overview" + history.suffix, version);

  const movementCurrencies = new Set(data?.items.flatMap(m => m.amount != null && m.currency ? [m.currency.toUpperCase()] : []));
  const commonCurrency = movementCurrencies.size === 1 ? [...movementCurrencies][0] : undefined;

  return <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 text-slate-100">
    <a href="/transactions" className="text-cyan-300 underline">История операций</a>
    <h1 className="text-2xl font-semibold">Т-Инвестиции</h1>
    {loadError && <p role="alert">{loadError}</p>}
    {!data && !loadError && <p role="status">Загрузка…</p>}
    {data && <>
      <TInvestConnection data={data} onChanged={() => { history.setOffset(0); setVersion(v => v + 1); }} />
      {data.accounts.length > 0 && <section><h2 className="text-lg font-semibold">Стоимость портфелей · {fx.currency}</h2>
        <ul>{data.accounts.map((a,i) => <li key={i} className="border-b border-slate-800 py-2">{a.name} · <strong>{fx.plain(Number(a.total), a.currency)}</strong><br/><small>На {date(a.synced_at)} МСК</small></li>)}</ul></section>}
      <section className="space-y-3"><h2 className="text-lg font-semibold">Движения по счетам{commonCurrency && " · " + commonCurrency}</h2>

        <HistoryFilters apply={history.apply} multipleCurrencies searchHint="Тикер, операция, счёт или сумма" filters={[
          {key:"account",label:"Счёт",choices:data.filter_accounts},
          {key:"kind",label:"Тип операции",choices:data.types},
          {key:"currency",label:"Валюта",choices:data.currencies.map(c => ({value:c,label:c.toUpperCase()}))}
        ]} />
        {pending && !loadError && <p role="status">Загрузка движений…</p>}
        {!pending && !loadError && <>
        {data.items.length === 0 && <p>{history.filtered || history.offset > 0 ? "По этим условиям движений нет." : "Движений пока нет."}</p>}
        <ul aria-label="Движения по счетам">{data.items.map(m => <li key={m.account_id + ":" + m.operation_id} className="space-y-1 border-b border-slate-800 py-3">
          <p>{m.name}{m.ticker && " · " + m.ticker}</p><p className="text-sm text-slate-400">{date(m.occurred_at)} МСК · {m.account}</p>
          {m.amount !== null && m.currency && <strong>{movementAmount.format(Number(m.amount))}{!commonCurrency && " " + m.currency.toUpperCase()}</strong>}
        </li>)}</ul>
        <HistoryPages offset={history.offset} hasMore={data.has_more} go={history.setOffset} />
        </>}
      </section>
    </>}
  </main>;
}
