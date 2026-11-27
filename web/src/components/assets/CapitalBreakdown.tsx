import { useValuation } from "../../context/ValuationContext";
import { Link } from "react-router-dom";
import type { AssetCategory } from "../../types/asset";
import type { Balance } from "./BankBalances";

export function CapitalBreakdown({ valued, separate, linked, pending }: {
  valued: AssetCategory[]; separate: Balance[]; linked: Map<string,Balance>; pending: AssetCategory[];
}) {
  const {money:formatRub}=useValuation();
  const bank = [...separate, ...linked.values()];
  const manual = valued.flatMap(c => c.items.length
    ? c.items.filter(i => !linked.has(i.id)).map(i => ({id:c.id+"/"+i.id, name:i.name, value:i.valueRub}))
    : c.totalRub ? [{id:c.id,name:c.title,value:c.totalRub}] : []);
  const groups = [
    {name:"Счета", rows:bank.map(s => ({id:s.id, name:s.name, value:Number(s.amount)}))},
    {name:"Ручные оценки", rows:manual},
  ];
  return <details className="mt-3 max-w-xl text-sm" data-testid="capital-breakdown">
    <summary className="cursor-pointer py-1 font-medium text-cyan-300">Из чего состоит сумма</summary>
    {groups.map(g => <section key={g.name} className="mt-3 border-t border-slate-700 pt-2">
      <div className="flex justify-between gap-2 font-semibold"><h3>{g.name}</h3><span>{formatRub(g.rows.reduce((sum,r)=>sum+r.value,0))}</span></div>
      <ul>{g.rows.map(r => <li key={r.id} className="flex justify-between gap-3 py-1 text-slate-300"><span>{r.name}</span><span className="shrink-0 tabular-nums">{formatRub(r.value)}</span></li>)}</ul>
    </section>)}
    <p className="mt-3 text-xs text-slate-400">Привязанный счёт заменяет ручную стоимость. Цели и бумаги внутри счёта уже входят в остаток.</p>
    {pending.length > 0 && <Link to="/settings#account-mapping" className="text-cyan-300 underline">Проверить оценки по образцу · {pending.length}</Link>}
  </details>;
}
