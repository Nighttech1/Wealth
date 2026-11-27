import { useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { formatRub } from "../utils/format";
import { useAssetList } from "./assets/AssetListTools";
import { bookAllocation, type BookPortfolio, type Holding } from "./assets/portfolioBook";
import { AssetItemSideMetrics } from "./assets/AssetItemSideMetrics";

const number = new Intl.NumberFormat("ru-RU", {maximumFractionDigits:2});
export function AssetCategoryCard({category}: {category:BookPortfolio}) {
  const list = useAssetList();
  const [expanded,setExpanded] = useState<string[]>([]);
  const [byGain,setByGain] = useState(false);
  const groups = bookAllocation([category]);
  const slices = groups.filter(g=>g.totalRub>0);
  const ordered = list.rows<Holding>(category.items,i=>i.name,i=>i.valueRub);
  if (byGain) ordered.sort((a,b)=>Number(b.gainPercent ?? -Infinity)-Number(a.gainPercent ?? -Infinity));
  return <article className="glass-card min-w-0 p-4 md:p-6">
    <header className="flex items-center gap-4">
      {slices.length>0 && <div role="img" aria-label={"Распределение портфеля "+category.title} className="h-20 w-20 shrink-0">
        <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={slices} dataKey="totalRub" nameKey="title" innerRadius="60%" outerRadius="95%" isAnimationActive={false}>
          {slices.map(g=><Cell key={g.id} fill={g.color}/>)}</Pie></PieChart></ResponsiveContainer></div>}
      <div><h3 className="text-lg font-semibold">{category.title}</h3><strong className="text-xl tabular-nums text-cyan-300">{formatRub(category.totalRub)}</strong></div>
    </header>
    {list.controls}
    <div tabIndex={0} role="region" aria-label={"Прокрутка позиций "+category.title} className="max-h-[27.5rem] max-w-full overflow-auto rounded-xl border border-slate-800 focus-visible:outline-cyan-400">
      <table aria-label={"Позиции портфеля "+category.title} className="w-full min-w-[60rem] table-auto text-xs tabular-nums sm:text-sm">
        <thead className="sticky top-0 z-10 bg-slate-950 text-slate-300"><tr><th scope="col" className="min-w-48 px-3 py-2 text-left">Позиция</th><th scope="col">Цена покупки, средняя</th><th scope="col">Цена сейчас</th><th scope="col">Стоимость</th><th scope="col">Прирост с покупки</th>
          <th scope="col"><button type="button" aria-pressed={byGain} onClick={()=>setByGain(v=>!v)} title="Сортировать позиции по изменению цены относительно покупки">Прибыль % {byGain ? "↓" : "↕"}</button></th></tr></thead>
        {groups.map(group=>{
          const rows=ordered.filter(i=>i.assetKind===group.title);
          if (group.items.length && !rows.length) return null;
          const open=expanded.includes(group.id) || list.filtered;
          return <tbody key={group.id}>
            <tr><th colSpan={6} className="pt-1"><button type="button" aria-expanded={open} className="flex w-full items-center justify-between rounded-lg bg-slate-800/70 px-2 py-3 text-left" onClick={()=>setExpanded(ids=>ids.includes(group.id)?ids.filter(id=>id!==group.id):[...ids,group.id])}>
              <span><span aria-hidden style={{color:group.color}}><i className="wealth-chevron"/></span> {group.title} · {group.items.length}</span><span>{formatRub(group.totalRub)}</span></button></th></tr>
            {open && !rows.length && <tr><td colSpan={6}>Брокер передал только общую оценку.</td></tr>}
            {open && rows.map(i=><tr key={i.id} data-position className="wealth-child h-11 border-b border-slate-800 text-right [overflow-wrap:anywhere]">
              <th scope="row" className="pr-1 text-left font-medium">{i.name}<small className="block text-slate-400">{i.quantity && number.format(Number(i.quantity))}</small></th>
              <td>{i.averagePrice != null ? number.format(Number(i.averagePrice))+" "+(i.currency ?? "").toUpperCase() : "—"}</td>
              <td>{i.price!=null && i.currency ? number.format(Number(i.price))+" "+i.currency.toUpperCase() : "—"}</td>
              <td>{i.unpriced ? "—" : formatRub(i.valueRub)}</td>
              <td>{i.priceGain != null ? number.format(Number(i.priceGain))+" "+(i.currency ?? "").toUpperCase() : "—"}</td>
              <td>{i.gainPercent!=null ? <span className={Number(i.gainPercent)<0?"text-rose-300":"text-emerald-300"}>{number.format(Number(i.gainPercent))}%</span> : <>{i.metric || "—"}<AssetItemSideMetrics item={i}/></>}</td>
            </tr>)}
          </tbody>;
        })}
      </table>
    </div>
    {!!ordered.length && <p className="mt-2 text-xs text-slate-400">Для бумаг показана прибыль от изменения цены с покупки, без выплат и комиссий.</p>}
  </article>;
}
