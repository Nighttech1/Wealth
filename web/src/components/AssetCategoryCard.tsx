import { useRef, useState, type PointerEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowDownWideNarrow } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { formatRub } from "../utils/format";
import { useAssetList } from "./assets/AssetListTools";
import { bookAllocation, type BookPortfolio, type Holding } from "./assets/portfolioBook";
import { AssetItemSideMetrics } from "./assets/AssetItemSideMetrics";
import { PerformanceSummary } from "./assets/PerformanceSummary";

const labels={name:"Позиция",averagePrice:"Цена покупки, средняя",price:"Цена сейчас",valueRub:"Стоимость",priceGain:"Прирост с покупки",gainPercent:"Прирост, %"};
type Column=keyof typeof labels;
const columns=Object.keys(labels) as Column[];
const number=new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2});
function loadOrder(key:string):Column[] {
  try {
    const saved:unknown=JSON.parse(localStorage.getItem(key)??"null");
    if (Array.isArray(saved) && saved.length===columns.length && columns.every(c=>saved.includes(c))) return saved;
  } catch { /* Storage may be unavailable in private mode. */ }
  return columns;
}
function cell(i:Holding,c:Column) {
  if (c==="name") return <>{i.name}<small className="block text-slate-400">{i.quantity && number.format(Number(i.quantity))}</small></>;
  if (c==="valueRub") return i.unpriced?"—":formatRub(i.valueRub);
  if (c==="gainPercent") return i.gainPercent!=null ? <span className={Number(i.gainPercent)<0?"text-rose-300":"text-emerald-300"}>{number.format(Number(i.gainPercent))}%</span> : <>{i.metric || "—"}<AssetItemSideMetrics item={i}/></>;
  return i[c]==null ? "—" : number.format(Number(i[c]))+" "+(i.currency??"").toUpperCase();
}

export function AssetCategoryCard({category}: {category:BookPortfolio}) {
  const list=useAssetList(), reduced=useReducedMotion();
  const [expanded,setExpanded]=useState<string[]>([]);
  const [byGain,setByGain]=useState(false);
  const storageKey="wealth-column-order:"+category.id;
  const [order,setOrder]=useState(()=>loadOrder(storageKey));
  const gesture=useRef<{source:Column;x:number;active:boolean}|null>(null);
  const suppressClick=useRef(false);
  const [target,setTarget]=useState<Column|null>(null);
  function move(from:Column,to:Column) {
    if (from===to) return;
    const next=order.filter(c=>c!==from);
    next.splice(order.indexOf(to),0,from);
    setOrder(next);
    try {localStorage.setItem(storageKey,JSON.stringify(next));} catch { /* Keep session order. */ }
  }
  function hit(e:PointerEvent<HTMLButtonElement>, scroll=false) {
    const elements=e.currentTarget.closest("tr")?.querySelectorAll<HTMLElement>("th[data-column]");
    if (!elements?.length) return;
    const region=e.currentTarget.closest('[role="region"]');
    const bounds=region?.getBoundingClientRect();
    if (scroll && bounds && region) {
      if (e.clientX>bounds.right-30) region.scrollLeft+=24;
      if (e.clientX<bounds.left+30) region.scrollLeft-=24;
    }
    const row=e.currentTarget.closest("tr")!;
    const rect=row.getBoundingClientRect();
    const under=document.elementFromPoint(e.clientX,rect.top+rect.height/2)?.closest<HTMLElement>("th[data-column]");
    if (under && under.parentElement===row) return under.dataset.column as Column;
    return ([...elements].find(th=>e.clientX<th.getBoundingClientRect().right)??elements[elements.length-1]).dataset.column as Column;
  }
  const groups=bookAllocation([category]);
  const slices=groups.filter(g=>g.totalRub>0);
  const ordered=list.rows<Holding>(category.items,i=>i.name,i=>i.valueRub);
  if (byGain) ordered.sort((a,b)=>Number(b.gainPercent??-Infinity)-Number(a.gainPercent??-Infinity));
  return <article className="glass-card min-w-0 p-4 md:p-6">
    <header className="flex items-center gap-3">
      {slices.length>0 && <div role="img" aria-label={"Распределение портфеля "+category.title} className="h-14 w-14 shrink-0 sm:h-16 sm:w-16">
        <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={slices} dataKey="totalRub" nameKey="title" innerRadius="65%" outerRadius="95%" isAnimationActive={false}>
          {slices.map(g=><Cell key={g.id} fill={g.color}/>)}</Pie></PieChart></ResponsiveContainer></div>}
      <div className="min-w-0 flex-1"><h3 className="text-lg font-semibold">{category.title}</h3>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2"><strong className="whitespace-nowrap text-xl tabular-nums text-cyan-300">{formatRub(category.totalRub)}</strong><PerformanceSummary portfolios={[category]}/></div>
      </div>
    </header>
    {list.controls}
    <div tabIndex={0} role="region" aria-label={"Прокрутка позиций "+category.title} className="wealth-holdings max-h-[27.5rem] max-w-full overflow-auto rounded-xl border border-slate-800 focus-visible:outline-cyan-400">
      <table aria-label={"Позиции портфеля "+category.title} className="w-full text-xs tabular-nums sm:text-sm">
        <thead className="sticky top-0 z-10 bg-slate-950 text-slate-300"><tr>{order.map(c=>
          <motion.th layout={reduced?false:"position"} layoutDependency={order} transition={{duration:0.2}} key={c} scope="col" data-column={c} data-target={target===c || undefined}>
            <button type="button" title="Перетащить столбец · Alt + ← / →" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" aria-pressed={c==="gainPercent"?byGain:undefined}
              onKeyDown={e=>{if (e.altKey && (e.key==="ArrowLeft" || e.key==="ArrowRight")) {e.preventDefault();const to=order[order.indexOf(c)+(e.key==="ArrowLeft"?-1:1)];if(to) move(c,to);}}}
              onPointerDown={e=>{if (!e.isPrimary || e.button!==0) return;gesture.current={source:c,x:e.clientX,active:false};suppressClick.current=false;e.currentTarget.setPointerCapture(e.pointerId);}}
              onPointerMove={e=>{const g=gesture.current;if(!g) return;if(Math.abs(e.clientX-g.x)>6) g.active=true;if(g.active) setTarget(hit(e,true)??null);}}
              onPointerCancel={()=>{gesture.current=null;setTarget(null);}}
              onPointerUp={e=>{const g=gesture.current;if(g?.active) {move(g.source,hit(e)??c);suppressClick.current=true;}gesture.current=null;setTarget(null);}}
              onClick={()=>{if(c==="gainPercent" && !suppressClick.current) setByGain(v=>!v);suppressClick.current=false;}}>
              {labels[c]}{c==="gainPercent" && <ArrowDownWideNarrow aria-hidden className={"ml-1 inline h-3.5 w-3.5 "+(byGain?"text-cyan-300":"text-slate-500")}/>}
            </button>
          </motion.th>)}</tr></thead>
        {groups.map(group=>{
          const rows=ordered.filter(i=>i.assetKind===group.title);
          if(group.items.length && !rows.length) return null;
          const open=expanded.includes(group.id) || list.filtered;
          return <tbody key={group.id}>
            <tr><th colSpan={order.length} className="pt-1"><button type="button" aria-expanded={open} className="flex w-full items-center justify-between rounded-lg bg-slate-800/70 px-3 py-3 text-left" onClick={()=>setExpanded(ids=>ids.includes(group.id)?ids.filter(id=>id!==group.id):[...ids,group.id])}>
              <span><span aria-hidden style={{color:group.color}}><i className="wealth-chevron"/></span> {group.title} · {group.items.length}</span><span>{formatRub(group.totalRub)}</span></button></th></tr>
            {open && !rows.length && <tr><td colSpan={order.length}>Брокер передал только общую оценку.</td></tr>}
            {open && rows.map(i=><tr key={i.id} data-position className="wealth-child h-11 border-b border-slate-800">
              {order.map(c=>c==="name"?<motion.th key={c} layout={reduced?false:"position"} layoutDependency={order} scope="row">{cell(i,c)}</motion.th>:<motion.td key={c} layout={reduced?false:"position"} layoutDependency={order}>{cell(i,c)}</motion.td>)}
            </tr>)}
          </tbody>;
        })}
      </table>
    </div>
  </article>;
}
