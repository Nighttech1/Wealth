import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { annualPercent, type CoverageRow } from "./annualInvestmentReturn";
import { coverageAction } from "./coverageHelp";
import { showMoney } from "./positionResultView";
import type { PortfolioPeriodResult } from "./periodResult";

export function ReturnCoverageDialog({rows, currency, reports, accountSummary, lifetimeSummary, close}:{
  rows:CoverageRow[]; currency:string; reports:PortfolioPeriodResult[]; accountSummary:string; lifetimeSummary:string|null; close:()=>void;
}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  const positions=new Map(reports.flatMap(report=>report.positions.map(p=>[p.item.id,p] as const)));
  return <dialog ref={ref} className="wealth-result-dialog" aria-label="Охват доходности" onCancel={close}>
    <div className="flex justify-between gap-3">
      <h2 className="text-lg font-semibold">Охват доходности</h2>
      <button type="button" onClick={close} autoFocus aria-label="Закрыть охват доходности"><X size={20}/></button>
    </div>
    <p className="mt-2 text-sm">{accountSummary}</p>
    {lifetimeSummary && <p className="mt-1 text-sm" data-whole-lifetime>{lifetimeSummary}</p>}
    <p className="my-3 text-sm text-slate-400">Медиана использует фактический XIRR открытых позиций за выбранный период. Расчёт заканчивается на последней подтверждённой оценке. Учитываются исполненные операции и полученные выплаты.</p>
    {[false,true].map(known=>{
      const list=rows.filter(r=>(r.rate!=null)===known);
      if(!list.length) return null;
      return <section key={String(known)} className="mt-4"><h3 className="font-semibold">{known?"Учтены в медиане":"Без подтверждённой ставки"} · {list.length}</h3>
        <ul className="divide-y divide-slate-700">{list.map(row=>{
          const fact=positions.get(row.id);
          return <li key={row.account+"/"+row.id} data-coverage-row data-included={known} className="py-2 text-sm">
            <div className="flex justify-between gap-3"><strong>{row.name}</strong>{known && <b className="whitespace-nowrap text-cyan-300">{annualPercent(row.rate)}</b>}</div>
            <div className="text-slate-400">{row.account} · {row.value==null?"Нет подтверждённой стоимости":showMoney(row.value,currency)}</div>
            {row.from && row.through && <p className="text-slate-400">
            {row.from.split("-").reverse().join(".")} — {row.through.split("-").reverse().join(".")}
          </p>}
          {row.reason && <p>{row.reason} {coverageAction(row.reason)}</p>}
            {fact && <p>Факт за месяц · {fact.amount==null?fact.reason:showMoney(fact.amount,fact.currency,true)}</p>}
          </li>;
        })}</ul></section>;
    })}
  </dialog>;
}
