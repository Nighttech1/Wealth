import { useState, type FormEvent, type ReactNode } from "react";
import { useValuation } from "../../context/ValuationContext";
import type { Report, Rub, Scenario } from "./ForecastWorkspace";

const input = "min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100";
const budgetName = "Свободные деньги бюджета";
const formatDate = (value: string) => value.split("-").reverse().join(".");

export function PortfolioComparison({report, scenarios}: {report: Report; scenarios: Scenario[]}) {
  const fx = useValuation();
  const cash = (v: Rub | undefined) => fx.plain(v == null ? null : Number(v));
  const [picked,setPicked] = useState("");
  const months = report.variants[0]!.rows;
  const lastDeal = scenarios.map(s=>s.terms.event.slice(0,7)).sort().at(-1);
  const fallback = months.find(row=>row.date.startsWith(lastDeal ?? "!")) ?? months[months.length-1]!;
  const date = months.some(row=>row.date===picked) ? picked : fallback.date;
  const index = months.findIndex(row=>row.date===date);
  const rows = report.variants.map(v=>v.rows[index]!);
  const metrics = [
    ["capital","Чистый капитал"], ["property","Стоимость приобретённого актива"],
    ["debt","Остаток долга"], ["payment","Платёж за месяц"], ["total_interest","Проценты с начала"],
  ] as const;
  function row(label: string, cells: ReactNode[], emphasis=false, key=label) {
    return <tr key={key} className={emphasis ? "border-y border-cyan-800/60 bg-cyan-950/30 font-semibold text-cyan-100" : "border-b border-slate-800"}>
      <th scope="row" className="px-3 py-2 text-left font-medium">{label}</th>
      {cells.map((cell,i)=><td key={report.variants[i]!.id} className="px-3 py-2 text-right">{cell}</td>)}
    </tr>;
  }
  return <section aria-label="Сравнение на дату" className="mt-6">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <h3 className="text-xl font-semibold">Сравнение на дату <small className="text-sm font-normal text-slate-400">{fx.currency}</small></h3>
      <label className="grid gap-1 text-sm">На конец периода
        <select aria-label="На конец периода" className={input} value={date} onChange={e=>setPicked(e.target.value)}>
          {months.map(m=><option key={m.date} value={m.date}>{formatDate(m.date)}</option>)}
        </select></label>
    </div>
    <div className="my-2 flex flex-wrap gap-2">{[...new Set(scenarios.map(s=>s.terms.event.slice(0,7)))].sort().map(month=>{
      const point = months.find(m=>m.date.startsWith(month));
      return point && <button type="button" className={input+" aria-pressed:border-cyan-400"} key={month}
        aria-pressed={date===point.date} onClick={()=>setPicked(point.date)}>Сделка · {formatDate(point.date).slice(3)}</button>;
    })}</div>
    <div className="overflow-x-auto rounded-xl border border-slate-800">
      <table aria-label="Показатели сценариев" className="w-full text-sm tabular-nums">
        <thead className="bg-slate-900"><tr><th scope="col" className="min-w-36 p-3 text-left">Показатель</th>
          {report.variants.map(v=><th scope="col" className="min-w-32 p-3 text-right" key={v.id}>{v.name}</th>)}</tr></thead>
        <tbody>
          {metrics.map(([key,label])=>row(label,rows.map(r=>cash(r[key])),key==="capital"))}
          {rows.length>1 && row("Разница в капитале с «"+report.variants[0]!.name+"»",rows.map((r,i)=>{
            const base = rows[0]!.capital;
            return !i || base==null || r.capital==null ? "—" : cash(Number(r.capital)-Number(base));
          }))}
          {row("Портфель оплаты",report.variants.map(v=>{
            const terms=scenarios.find(s=>s.id===v.id)?.terms;
            if (!terms || ["income","expense"].includes(terms.kind)) return "—";
            return report.portfolios.find(p=>p.id===terms.funding_id)?.name ?? budgetName;
          }))}
          {report.portfolios.map(p=>row(p.name,rows.map(r=>cash(r.portfolios[p.id])),false,"account:"+p.id))}
          {row(budgetName,rows.map(r=>cash(r.portfolios.budget)))}
          {row("Максимальная нехватка на платёж к этой дате",rows.map(r=>r.first_shortfall ?
            <span className="text-amber-300">{cash(r.shortfall)} · впервые {formatDate(r.first_shortfall)}</span> : cash(r.shortfall)))}
        </tbody>
      </table>
    </div>
  </section>;
}

type Patch = {rates: Record<string,string>; budget_id?: string};

export function PortfolioAssumptions({report,save}: {report: Report; save: (patch: Patch)=>Promise<void>}) {
  const accounts = report.portfolios.filter(p=>!p.id.startsWith("legacy:"));
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const patch: Patch = {rates:{}};
    for (const p of accounts) {
      const v = String(fields.get("rate:"+p.id));
      if (Number(v)!==Number(report.rates[p.id] ?? 0)) patch.rates[p.id]=v;
    }
    const budget = String(fields.get("budget"));
    if (budget!==report.budget_id) patch.budget_id=budget;
    setBusy(true);setError("");
    try { await save(patch); } catch (err) { setError((err as Error).message); } finally {setBusy(false);}
  }
  return <details className="my-4 rounded-xl border border-slate-700 p-3">
    <summary className="cursor-pointer font-medium text-cyan-200">Доходность портфелей и распределение бюджета</summary>
    <p className="my-3 max-w-3xl text-sm text-slate-400">Укажи среднюю годовую доходность каждого портфеля. По умолчанию 0%. Ставки общие для всех сценариев. До сделки работает весь положительный остаток, после неё — оставшаяся сумма. Для оплаты модель допускает продажу позиций по расчётной стоимости.</p>
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {accounts.map(p=><label className="grid gap-1 text-sm" key={p.id}>{p.name} · % в год
        <input className={input} required type="number" min="-99" max="100" step="0.0001" name={"rate:"+p.id} defaultValue={report.rates[p.id] ?? 0}/>
      </label>)}
      <label className="grid gap-1 text-sm">Куда направлять остаток бюджета
        <select aria-label="Куда направлять остаток бюджета" name="budget" className={input} defaultValue={report.budget_id}>
          <option value="budget">{budgetName}</option>{accounts.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
      <p className="text-sm text-slate-400 sm:col-span-2 lg:col-span-3">Доходы минус расходы поступают в конце месяца. Взнос и платежи списываются в даты сделки и погашения. При нехватке денег расчёт показывает дефицит выбранного портфеля. Налоги, комиссии и проценты за финансирование дефицита исключены.</p>
      <button disabled={busy} className={input+" justify-self-start text-cyan-200"}>{busy ? "Сохраняю…" : "Сохранить допущения"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  </details>;
}
