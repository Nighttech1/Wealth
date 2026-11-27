import { useEffect, useState } from "react";
import { useValuation } from "../../context/ValuationContext";
import { observedMonth } from "./portfolioPerformance";

type Entry={side:"покупка"|"продажа"; name:string; amount:number};

async function list(month:string,signal:AbortSignal):Promise<Entry[]> {
  const res=await fetch("/api/v1/director/trade-plan/"+encodeURIComponent(month),{signal,cache:"no-store"});
  if(!res.ok) throw Error("Не удалось загрузить финансовый план");
  const data=await res.json();
  if(!Array.isArray(data.items)) throw Error("Сервер не вернул финансовый план");
  return data.items;
}

export function MonthlyTradePlan() {
  const fx=useValuation();
  const [month,setMonth]=useState(()=>observedMonth(new Date()));
  const [items,setItems]=useState<Entry[]|null>(null);
  const [error,setError]=useState("");
  const [revision,reload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setItems(null); setError("");
    list(month,controller.signal).then(rows=>{if(!controller.signal.aborted) setItems(rows);})
      .catch(e=>{if(!controller.signal.aborted) setError(e.message);});
    return ()=>controller.abort();
  },[month,revision]);
  return <section className="overflow-y-auto p-5" aria-label="Покупки и продажи">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <label className="flex items-center gap-2">Месяц <input className="rounded border border-slate-700 bg-slate-950 p-2" type="month" value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value);}}/></label>
      <button className="text-sm text-cyan-300" onClick={()=>reload(r=>r+1)}>Обновить план</button>
    </div>
    {error ? <p role="alert">{error}</p> : !items ? <p>Загрузка…</p> : items.length ? <table className="my-4 w-full text-left text-sm">
      <caption className="pb-2 text-left text-xs text-slate-400">Суммы в {fx.currency}</caption>
      <thead><tr><th>Операция</th><th>Актив</th><th className="text-right">Сумма</th></tr></thead>
      <tbody>{items.map(row=><tr className="border-t border-slate-700" key={row.side+":"+row.name}><td className="py-2 capitalize">{row.side}</td><td>{row.name}</td><td className="text-right tabular-nums">{fx.plain(row.amount)}</td></tr>)}</tbody>
    </table> : <p className="my-4 text-slate-400">На этот месяц покупок и продаж пока нет.</p>}
    <p className="mt-4 text-sm text-slate-400">Команда советнику для записи суммы в рублях</p>
    <code className="text-sm text-cyan-200">Финплан {month} покупка 10000 SBER</code>
    <p className="mt-2 text-xs text-slate-400">Для продажи укажи «продажа». Повторная команда обновит сумму, сумма 0 удалит строку.</p>
  </section>;
}
