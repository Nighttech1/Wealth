import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "react-router-dom";

import { useValuation } from "../../context/ValuationContext";

const api = "/api/v1/director/forecasts";
const control = "rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm";
const action = "rounded-lg border border-cyan-400/50 px-3 py-2 text-sm text-cyan-200";
const cash = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
type Rub = number | string | null;
const rub = (v: Rub) => v == null ? "—" : cash.format(Number(v));
const dateLabel = (s: string) => s.split("-").reverse().join(".");
const kinds = { mortgage: "Ипотека", purchase: "Покупка за свои", income: "Регулярный доход", expense: "Регулярный расход" };
type Kind = keyof typeof kinds;
type Scenario = { id: string; terms: { name: string; event: string; kind: Kind; amount: Rub; down: Rub; years: number; annual_rate: Rub } };
type Line = Record<"gross" | "capital" | "change" | "property" | "debt" | "income" | "expense" | "principal" | "interest" | "payment" | "down" | "flow" | "extra_income" | "extra_expense", Rub> & {
  date: string; detail: { income: Record<string, Rub>; expense: Record<string, Rub> };
};
type Variant = { id: string; name: string; rows: Line[] };
type Report = { start: string; end: string; assets: { name: string; value: Rub }[]; warnings: string[]; variants: Variant[] };

async function read<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...options });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Error(typeof data.detail === "string" ? data.detail : "Проверь вводные и доступ к Wealth.");
  }
  return response.json();
}
const post = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function CreateForecast({ onSave }: { onSave: (id: string) => void }) {
  const [kind, setKind] = useState<Kind>("mortgage");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [request, setRequest] = useState({ serialized: "", id: "" });
  const field = (name: string, label: string, type: string, props = {}) => <label className="grid gap-1 text-sm">{label}
    <input className={control} name={name} type={type} required {...props} /></label>;
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    const serialized = JSON.stringify(body);
    const id = request.serialized === serialized ? request.id : crypto.randomUUID();
    setRequest({ serialized, id }); setBusy(true); setError("");
    try {
      const result = await read<{id:string}>(api, post({ ...body, request_id: id }));
      onSave(result.id);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return <form onSubmit={save} className="my-4 grid gap-3 rounded-xl bg-slate-900/70 p-4 sm:grid-cols-2 lg:grid-cols-3">
    {field("name", "Название сценария", "text", { maxLength: 100 })}
    <label className="grid gap-1 text-sm">Изменение<select name="kind" value={kind} className={control} onChange={e=>setKind(e.target.value as Kind)}>
      {Object.entries(kinds).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
    {field("event", "Дата изменения", "date")}
    {field("amount", kind === "mortgage" ? "Сумма кредита, ₽" : kind === "purchase" ? "Цена покупки, ₽" : "Сумма в месяц, ₽", "number", { min: 0.01, step: "0.01" })}
    {kind === "mortgage" && <>{field("annual_rate","Ставка, % годовых","number",{min:0,max:100,step:"0.0001"})}
      {field("years","Срок кредита, лет","number",{min:1,max:50})}
      {field("down","Первоначальный взнос, ₽","number",{min:0,step:"0.01"})}</>}
    <div className="self-end"><button className={action} disabled={busy}>{busy ? "Сохраняю…" : "Сохранить сценарий"}</button></div>
    {error && <p role="alert">{error}</p>}
  </form>;
}

const assetMetrics = [["property","Купленный актив"],["change","Изменение денег"],["gross","Активы всего"],["debt","Остаток долга"],["capital","Чистый капитал"]] as const;
const budgetMetrics = [["income","Доходы"],["expense","Текущие расходы"],["down","Взнос / покупка"],["interest","Проценты"],["principal","Погашение долга"],["payment","Платёж всего"],["flow","Свободный поток"]] as const;

function Ledger({ report, selected, budget }: { report: Report; selected: Scenario[]; budget?: boolean }) {
  const fx = useValuation();
  const displayAmount = (value: Rub) => budget ? rub(value) : fx.plain(value == null ? null : Number(value));
  const [step,setStep] = useState(12);
  const [page,setPage] = useState(0);
  const [details,setDetails] = useState(false);
  const [difference,setDifference] = useState(false);
  const rows = report.variants[0]!.rows;
  const pageCount = Math.ceil(rows.length/12);
  const current = Math.min(page,pageCount-1);
  const first = current*12;
  const changes = new Set(selected.map(s=>s.terms.event.slice(0,7)));
  const indexes = rows.map((_,i)=>i).filter(i=>budget ? i>=first && i<first+12 :
    (i+1)%step===0 || i===rows.length-1 || changes.has(rows[i]!.date.slice(0,7)));
  const metrics = budget ? budgetMetrics : assetMetrics;
  const positions = !budget && details ? report.assets : [];
  const title = budget ? "Месячный бюджет" : "Активы";
  const opening = report.assets.reduce((s,a)=>s+Number(a.value),0);
  function cell(v: Rub, ref: Rub, idx: number) {
    if (!difference || !idx) return displayAmount(v);
    if (v == null || ref == null) return "—";
    const n = Number(v)-Number(ref);
    const amount = displayAmount(n);
    return n > 0 && amount !== "—" ? "+" + amount : amount;
  }
  return <section aria-label={title} className="mt-7 min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-xl font-semibold">{title} <small className="text-sm font-normal text-slate-400">{budget ? "RUB" : fx.currency}</small></h3>
      {budget ? <label className="text-sm">Период <select aria-label="Период бюджета" className={control} value={current} onChange={e=>setPage(Number(e.target.value))}>
        {Array.from({length:pageCount},(_,p)=><option key={p} value={p}>{dateLabel(rows[p*12]!.date).slice(3)} — {dateLabel(rows[Math.min(rows.length-1,p*12+11)]!.date).slice(3)}</option>)}</select></label> :
        <label className="text-sm">Шаг <select className={control} aria-label="Шаг активов" value={step} onChange={e=>setStep(Number(e.target.value))}>
          {[[6,"Полгода"],[12,"Год"],[36,"3 года"],[60,"5 лет"]].map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>}
    </div>
    <div className="my-3 flex flex-wrap gap-5 text-sm text-slate-300">
      <label><input type="checkbox" checked={details} onChange={e=>setDetails(e.target.checked)} /> {budget ? "Статьи бюджета" : "Состав активов"}</label>
      {report.variants.length>1 && <label><input type="checkbox" checked={difference} onChange={e=>setDifference(e.target.checked)} /> Разница с «{report.variants[0]!.name}»</label>}
    </div>
    <div className="max-w-full overflow-auto rounded-xl border border-slate-800"><table aria-label={title} className="w-full border-collapse whitespace-nowrap text-right text-sm tabular-nums">
      <thead className="bg-slate-900 text-slate-300"><tr>{["Дата", ...(report.variants.length>1?["Сценарий"]:[]),...metrics.map(m=>m[1]), ...positions.map(a=>a.name)].map((h,col)=><th scope="col" className="px-3 py-3" key={col}>{h}</th>)}</tr></thead>
      <tbody>{!budget && <tr className="border-b border-slate-700 text-slate-300"><th className="p-3">{dateLabel(report.start)} · старт</th>
        {report.variants.length>1 && <td>Общий снимок</td>}<td>0</td><td>0</td><td>{report.assets.length ? displayAmount(opening) : "—"}</td><td>0</td><td className="p-3">{report.assets.length ? displayAmount(opening) : "—"}</td>
        {positions.map((a,i)=><td className="px-3" key={i}>{displayAmount(a.value)}</td>)}</tr>}
      {indexes.map(i=>report.variants.map((v,n)=>{
        const row = v.rows[i]!, ref = rows[i]!;
        return <tr key={v.id+row.date} className="border-b border-slate-800/70 hover:bg-slate-900/70">
          <th scope="row" className="px-3 py-2 font-normal text-slate-400">{dateLabel(row.date)}</th>
          {report.variants.length>1 && <td className="px-3 text-left">{v.name}</td>}
          {metrics.map(([key])=><td key={key} className={key==="capital" || key==="flow" ? "px-3 font-semibold text-cyan-200" : "px-3"}>{cell(row[key],ref[key],n)}</td>)}
          {positions.map((a,i)=><td className="px-3" key={i}>{cell(a.value,a.value,n)}</td>)}</tr>;
      }))}</tbody></table></div>
    {details && budget && (
      <div className="mt-3 space-y-2 text-sm">{indexes.map(i=><details key={i}><summary className="cursor-pointer">{dateLabel(rows[i]!.date)}</summary>
        {report.variants.map(v=><div key={v.id} className="my-2 rounded-lg bg-slate-900 p-3"><b>{v.name}</b>
          {(["income","expense"] as const).map(k=><div key={k}><span className="text-slate-400">{k==="income"?"Доходы":"Расходы"}</span>
            {Object.entries(v.rows[i]!.detail[k]).map(([label,value])=><p key={label}>{label} · {rub(value)}</p>)}
            {Number(v.rows[i]![k==="income"?"extra_income":"extra_expense"])>0 && <p>Изменение по сценарию · {rub(v.rows[i]![k==="income"?"extra_income":"extra_expense"])}</p>}</div>)}</div>)}</details>)}</div>)}
  </section>;
}

export function ForecastWorkspace() {
  const [params, setParams] = useSearchParams();
  const [items,setItems] = useState<Scenario[]>([]);
  const [loading,setLoading] = useState(true);
  const [listError,setListError] = useState("");
  const [reload,setReload] = useState(0);
  const [form,setForm] = useState(false);
  const [chosen,setChosen] = useState<string[]>([]);
  const [baseline,setBaseline] = useState(true);
  const [attempt,setAttempt] = useState(0);
  const [report,setReport] = useState<Report|null>(null);
  const [error,setError] = useState("");
  const [income,setIncome] = useState("");
  const [expense,setExpense] = useState("");
  const [overrides,setOverrides] = useState({});
  const refresh = useCallback(()=>setReload(n=>n+1),[]);
  useEffect(()=>{
    window.addEventListener("wealth-synchronization",refresh);
    window.addEventListener("focus",refresh);
    const interval=window.setInterval(refresh,30000);
    return ()=>{window.removeEventListener("wealth-synchronization",refresh); window.removeEventListener("focus",refresh);window.clearInterval(interval);};
  },[refresh]);
  useEffect(()=>{
    const controller = new AbortController();
    read<Scenario[]>(api,{signal:controller.signal}).then(v=>{
      setItems(v);setListError("");
    }).catch(e=>{if(!controller.signal.aborted)setListError(e.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[reload]);
  const compare=params.get("forecast")==="compare";
  const activeId=params.get("forecast") || items[items.length-1]?.id;
  const active=items.find(i=>i.id===activeId);
  const selected=compare ? items.filter(i=>chosen.includes(i.id)) : active ? [active] : [];
  const ids=selected.map(s=>s.id).join(",");
  useEffect(()=>{
    setReport(null);setError("");
    if(!ids) return;
    const controller=new AbortController();
    read<Report>(api+"/projection",{...post({ids:ids.split(","),baseline:compare && baseline,...overrides}),signal:controller.signal})
      .then(v=>{if(!controller.signal.aborted)setReport(v);})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[ids,compare,baseline,overrides,attempt]);
  const switchTo=(id:string)=>setParams({forecast:id});
  return <section aria-label="Сценарии прогноза" className="glass-card mt-6 min-w-0 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-semibold">Мои сценарии</h2>
      <button className={action} aria-expanded={form} onClick={()=>setForm(!form)}>{form?"Свернуть форму":"+ Новый сценарий"}</button></div>
    {form && <CreateForecast onSave={id=>{setForm(false);refresh();switchTo(id);}}/>}
    {listError && <p role="alert">{listError} <button className={action} onClick={refresh}>Повторить загрузку</button></p>}
    {loading && <p role="status">Загружаю сценарии…</p>}
    {!loading && !items.length && !listError && <p className="mt-3 text-slate-400">Здесь появятся сценарии, созданные тобой или финансовым аналитиком.</p>}
    {items.length>0 && <><nav aria-label="Вкладки сценариев" className="my-4 flex gap-2 overflow-x-auto border-b border-slate-700 pb-3">
      {items.map(i=><button key={i.id} className={control+" shrink-0 aria-pressed:border-cyan-400 aria-pressed:text-cyan-200"} aria-pressed={i.id===activeId}
        onClick={()=>switchTo(i.id)}>{i.terms.name}</button>)}
      <button className={action+" shrink-0"} aria-pressed={compare} onClick={()=>{if(!chosen.length)setChosen(items.slice(-2).map(i=>i.id));switchTo("compare");}}>Сравнить сценарии</button></nav>
      {compare ? <fieldset className="flex flex-wrap gap-4 text-sm"><legend className="mb-2 font-semibold">Варианты для сравнения</legend>
        <label><input type="checkbox" checked={baseline} onChange={e=>setBaseline(e.target.checked)}/> Без изменения</label>
        {items.map(s=><label key={s.id}><input type="checkbox" checked={chosen.includes(s.id)}
          onChange={e=>setChosen(e.target.checked?[...chosen,s.id]:chosen.filter(id=>id!==s.id))}/> {s.terms.name}</label>)}</fieldset> :
        active ? <p className="text-sm text-slate-300">{kinds[active.terms.kind]} · {dateLabel(active.terms.event)} · {rub(active.terms.amount)} ₽
          {active.terms.kind==="mortgage" && <> кредита · {rub(active.terms.annual_rate)}% годовых · {active.terms.years} лет · взнос {rub(active.terms.down)} ₽</>}</p> :
        <p>Эта вкладка недоступна. Выбери сценарий из списка.</p>}
      {compare && !ids && <p>Выбери хотя бы один сценарий.</p>}
      {ids && !report && !error && <p role="status" className="mt-3">Рассчитываю прогноз…</p>}
      {error && <p role="alert">{error} <button className={action} onClick={()=>setAttempt(a=>a+1)}>Повторить расчёт</button></p>}
      {report && <><p className="mt-3 text-sm text-slate-400">Снимок на {dateLabel(report.start)} · горизонт до {dateLabel(report.end)}.
        {compare && " Все варианты рассчитаны по самому раннему из выбранных снимков до общей конечной даты."}</p>
        {report.warnings.map(w=><p key={w} className="mt-1 text-sm text-amber-300">{w}</p>)}
        <details className="mt-3 text-sm"><summary className="cursor-pointer text-cyan-200">Допущения и месячный план</summary>
          <p className="my-2 max-w-3xl text-slate-400">Цены активов постоянны. Статьи берутся из плана соответствующего месяца. При отсутствии плана доходов или расходов повторяется последний известный план соответствующего направления. Неполные месяцы пропорциональны числу дней. Платёж по ипотеке аннуитетный, первый через месяц. Оценки в рублях, без инфляции и расходов по сделке.</p>
          <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();setOverrides({income:income||null,expense:expense||null});}}>
            <label className="grid gap-1">Доходы в месяц, ₽<input type="number" min="0" step="0.01" className={control} value={income} placeholder="Из бюджета" onChange={e=>setIncome(e.target.value)}/></label>
            <label className="grid gap-1">Расходы в месяц, ₽<input type="number" min="0" step="0.01" className={control} value={expense} placeholder="Из бюджета" onChange={e=>setExpense(e.target.value)}/></label>
            <button className={action}>Применить к расчёту</button></form></details>
        <Ledger key={"a"+ids} report={report} selected={selected}/><Ledger key={"b"+ids} report={report} selected={selected} budget/>
      </>}
    </>}
  </section>;
}
