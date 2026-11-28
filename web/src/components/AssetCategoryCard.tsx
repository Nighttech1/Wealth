import { useRef, useState, type PointerEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowDownWideNarrow } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { useValuation } from "../context/ValuationContext";
import { useAssetList } from "./assets/AssetListTools";
import { bookAllocation, type BookPortfolio, type Holding } from "./assets/portfolioBook";
import { AssetItemSideMetrics } from "./assets/AssetItemSideMetrics";
import { forecastPositionIncome, holdingIncome, holdingReceipts } from "./assets/portfolioPerformance";
import { DragScrollArea } from "./ui/DragScrollArea";
import { PerformanceSummary } from "./assets/PerformanceSummary";

const labels={name:"Позиция",quantity:"Кол-во",averagePrice:"Средняя покупка",price:"Цена сейчас",valueRub:"Стоимость",priceGain:"Прирост с покупки",gainPercent:"Темп прироста",income:"Прибыль",forecast:"Прогноз выплат за год",forecastYield:"Годовая доходность к покупке"};
type Column=keyof typeof labels;
const columns=Object.keys(labels) as Column[];
const number=new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2});
function loadOrder(key:string):Column[] {
  try {
    const saved:unknown=JSON.parse(localStorage.getItem(key)??"null");
    if (Array.isArray(saved)) {
      const order:Column[]=[...new Set<Column>(saved.filter(c=>columns.includes(c)))];
      if (!order.includes("quantity")) order.splice(order.indexOf("name")+1,0,"quantity");
      if (order.includes("forecast") && !order.includes("forecastYield")) order.splice(order.indexOf("forecast")+1,0,"forecastYield");
      return [...order,...columns.filter(c=>!order.includes(c))];
    }
  } catch { /* Storage may be unavailable in private mode. */ }
  return columns;
}
const unavailable=<span title="Недостаточно данных для расчёта">—</span>;
type Valuation=ReturnType<typeof useValuation>;
function incomeCell(rows:Holding[],portfolio:BookPortfolio,fx:Valuation) {
  const total=fx.total(holdingIncome(portfolio,rows));
  if(total==null) return unavailable;
  const display=number.format(total);
  const receipts=holdingReceipts(portfolio,rows);
  if(!receipts.length) return display;
  return <details className="wealth-receipts" data-no-drag-scroll><summary aria-label={"Расшифровка прибыли "+display}>{display}</summary>
    <ul>{receipts.map((r,index)=><li key={index}>{r.day??r.month} · {r.kind?.includes("TAX")?"Налог":r.kind?.includes("COUPON")?"Купон":r.kind?.includes("DIV")?"Дивиденды":"Выплата"} · {fx.plain(Number(r.amount),r.currency??"")}</li>)}</ul></details>;
}
function percent(n:number) {
  return <span className={n<0?"text-rose-300":n>0?"text-emerald-300":undefined}>{number.format(n)}</span>;
}
function aggregate(rows:Holding[], column:Column, portfolio:BookPortfolio, fx:Valuation) {
  if (column==="income") return incomeCell(rows,portfolio,fx);
  if (column==="forecast" || column==="forecastYield") {
    const prediction = forecastPositionIncome(portfolio, rows, fx.convert);
    const value = column === "forecast" ? prediction.amount : prediction.yieldOnCost;
    if (value == null) return unavailable;
    const basis = prediction.asOf
      ? "Календарь выплат за предыдущие 12 месяцев на " + prediction.asOf
      : "План выплат по активу на следующие 12 месяцев";
    return <span title={basis}>{number.format(value)}</span>;
  }
  if (!rows.length) return unavailable;
  if (column==="quantity") {
    if (rows.some(i=>i.quantity==null)) return unavailable;
    if (rows[0].assetKind==="Деньги" && rows.length>1 && new Set(rows.map(i=>i.name.split(" · ")[0])).size>1)
      return <span title="Количество в разных валютах">Разные валюты</span>;
    return number.format(rows.reduce((n,i)=>n+Number(i.quantity),0));
  }
  if (column==="gainPercent" && rows.length===1)
    return rows[0].gainPercent==null ? unavailable : percent(Number(rows[0].gainPercent));
  if (column==="gainPercent") {
    let cost=0, gain=0;
    for (const i of rows) {
      if (i.unpriced || !Number(i.price) || i.gainPercent==null || Number(i.gainPercent)<=-100) return unavailable;
      const clean=i.valueRub*Number(i.price)/(Number(i.price)+Number(i.accrued??0));
      const basis=clean/(1+Number(i.gainPercent)/100);
      gain+=clean-basis; cost+=basis;
    }
    return cost>0 ? percent(100*gain/cost) : unavailable;
  }
  if (column!=="price" && column!=="averagePrice" && column!=="priceGain") return unavailable;
  let amount=0, units=0;
  for (const i of rows) {
    if (i[column]==null || !i.currency) return unavailable;
    const weight=column==="priceGain" ? 1 : Number(i.quantity);
    const value=fx.convert(Number(i[column]),i.currency);
    if (!Number.isFinite(weight) || value==null) return unavailable;
    amount+=value*weight;
    units+=weight;
  }
  return column==="priceGain" ? number.format(amount) : units ? number.format(amount/units) : unavailable;
}
function cell(i:Holding,c:Column,portfolio:BookPortfolio,fx:Valuation) {
  if (c==="name") return <>{i.name}{!portfolio.source && <><small className="block text-slate-400">{i.metric}</small><AssetItemSideMetrics item={i}/></>}</>;
  if (c==="valueRub") return i.unpriced?unavailable:fx.plain(i.valueRub);
  return aggregate([i],c,portfolio,fx);
}

export function AssetCategoryCard({category}: {category:BookPortfolio}) {
  const fx=useValuation();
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
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2"><strong className="whitespace-nowrap text-xl tabular-nums text-cyan-300">{fx.money(category.totalRub)}</strong><PerformanceSummary portfolios={[category]}/></div>
      </div>
    </header>
    <p className="mt-3 text-xs text-slate-400">Суммы в {fx.currency} · доходность, темп прироста, доходность к покупке и IRR в процентах</p>
    {list.controls}
    <DragScrollArea role="region" label={"Прокрутка позиций "+category.title} className="wealth-holdings max-h-[27.5rem] max-w-full overflow-auto rounded-xl border border-slate-800 focus-visible:outline-cyan-400">
      <table aria-label={"Позиции портфеля "+category.title} className="w-full text-xs tabular-nums sm:text-sm">
        <thead className="sticky top-0 z-10 bg-slate-950 text-slate-300"><tr>{order.map(c=>
          <motion.th layout={reduced?false:"position"} layoutDependency={order} transition={{duration:0.2}} key={c} scope="col" data-column={c} data-target={target===c || undefined}>
            <button type="button" title={c==="forecast"?"Годовые дивиденды или купоны на бумагу × текущее количество. Прогноз предполагает повторение выплат. Для ручного актива используется введённый план.":c==="forecastYield"?"Годовой прогноз выплат / стоимость покупки текущего пакета × 100. Личные налоговые удержания не моделируются.":c==="income"?"Исполненные выплаты и привязанные к бумаге удержания за историю счёта. Нажми на сумму для расшифровки.":"Перетащить столбец · Alt + ← / →"} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" aria-pressed={c==="gainPercent"?byGain:undefined}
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
            <tr className="wealth-subtotal">{order.map(c=>c==="name"?
              <th scope="row" key={c}><button type="button" aria-expanded={open} onClick={()=>setExpanded(ids=>ids.includes(group.id)?ids.filter(id=>id!==group.id):[...ids,group.id])}>
                <span aria-hidden style={{color:group.color}}><i className="wealth-chevron"/></span> {group.title} · {rows.length}
              </button></th>:
              <td key={c} data-column={c}>{c==="valueRub" ? list.filtered && rows.length ? (rows.some(i=>i.unpriced)?unavailable:fx.plain(rows.reduce((sum,i)=>sum+i.valueRub,0))) : fx.plain(group.totalRub) : aggregate(rows,c,category,fx)}</td>)}</tr>
            {open && !rows.length && <tr><td colSpan={order.length}>Брокер передал только общую оценку.</td></tr>}
            {open && rows.map(i=><tr key={i.id} data-position={i.id} className="wealth-child h-11 border-b border-slate-800">
              {order.map(c=>c==="name"?<motion.th key={c} layout={reduced?false:"position"} layoutDependency={order} scope="row">{cell(i,c,category,fx)}</motion.th>:<motion.td data-column={c} key={c} layout={reduced?false:"position"} layoutDependency={order}>{cell(i,c,category,fx)}</motion.td>)}
            </tr>)}
          </tbody>;
        })}
      </table>
    </DragScrollArea>
  </article>;
}
