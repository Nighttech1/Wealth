import { useValuation } from "../../context/ValuationContext";

export function ValuationSettings() {
  const {currency,rates,date,stale,busy,error,save}=useValuation();
  const options=Array.from(new Set([currency,...Object.keys(rates)])).sort();
  return <section id="valuation" className="glass-card mt-4 p-5 md:p-6">
    <h2 className="text-xl font-semibold">Валюта оценки активов</h2>
    <label className="my-3 flex flex-wrap items-center gap-3">Валюта портфеля
      <select className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2" disabled={busy} value={currency} onChange={e=>void save(e.target.value)}>
        {options.map(c=><option key={c}>{c}</option>)}
      </select>
    </label>
    <p role="status" className="text-sm text-slate-400">{error || (busy ? "Загрузка…" : date ? (stale ? "Последние доступные курсы ЦБ РФ" : "Курсы ЦБ РФ")+" на "+date : "Курсы ЦБ пока недоступны")}</p>
    {date && <details className="mt-3 text-sm"><summary className="cursor-pointer text-cyan-300">Курсы конвертации</summary>
      <ul className="mt-2 grid gap-1 sm:grid-cols-2">{Object.entries(rates).sort(([a],[b])=>a.localeCompare(b)).map(([c,r])=><li key={c}>1 {c} = {rates[currency] ? (r / rates[currency]).toLocaleString("ru-RU",{maximumSignificantDigits:8}) : "—"} {currency}</li>)}</ul></details>}
    <p className="mt-2 text-xs text-slate-400">Денежные показатели активов, включая историю, показаны по одному курсу оценки.</p>
  </section>;
}
