import { useMemo, useRef, useState, type PointerEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { useValuation } from "../context/ValuationContext";
import { BondYield } from "./assets/BondReturnDetails";
import { PositionResultDialog, shortDay } from "./assets/PositionResultDialog";
import type { PortfolioPeriodResult, ResultPeriod } from "./assets/periodResult";
import { knownSum, moneyUnit, orderPositions, showMoney, showNumber, statusNames, type PositionResult, type PositionStatus, type ResultSort } from "./assets/positionResultView";
import "./assets/positionResults.css";
import { bookAllocation, type BookPortfolio, type Holding } from "./assets/portfolioBook";
import { AssetItemSideMetrics } from "./assets/AssetItemSideMetrics";
import { holdingPerformance, holdingReceipts } from "./assets/portfolioPerformance";
import { DragScrollArea } from "./ui/DragScrollArea";
import { useTableColumns } from "./ui/useTableColumns";
import { annualPercent } from "./assets/annualInvestmentReturn";
import { DonutTooltip } from "./charts/DonutTooltip";
import { PerformanceSummary } from "./assets/PerformanceSummary";

const labels = {
  name: "Позиция", totalReturn: "Итог за период", valueRub: "Стоимость", income: "Получено выплатами",
  cashYield: "Доход выплат за 12 мес.", ytm: "К погашению (YTM)", quantity: "Кол-во",
  averagePrice: "Средняя покупка", price: "Цена сейчас", priceGain: "Прирост цены", forecast: "Прогноз выплат на 12 месяцев",
};
type Column = keyof typeof labels;
type MoneyColumn = Exclude<Column, "name" | "quantity" | "ytm" | "cashYield" | "totalReturn" | "income">;
const columns = Object.keys(labels) as Column[];
const defaultWidths: Record<Column, number> = {
  cashYield: 148, ytm: 142, name: 196, totalReturn: 176, quantity: 96, averagePrice: 140, price: 128,
  valueRub: 140, priceGain: 140, income: 188, forecast: 156,
};
const hasModes = (column: Column): column is MoneyColumn => column !== "name" && column !== "quantity" && column !== "ytm" && column !== "cashYield" && column !== "totalReturn" && column !== "income";
const percentBasis: Record<MoneyColumn, string> = {
  averagePrice: "Средняя цена покупки принята за 100%",
  price: "Текущая цена в процентах от средней цены покупки",
  valueRub: "Доля в текущей стоимости портфеля",
  priceGain: "Изменение цены в процентах от стоимости покупки открытой позиции",
  forecast: "Ожидаемые выплаты за 12 месяцев в процентах годовых от стоимости покупки открытой позиции",
};
const number = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2});
const unavailable = <span title="Недостаточно данных для расчёта">—</span>;
type Valuation = ReturnType<typeof useValuation>;
type Performance = ReturnType<typeof holdingPerformance>;

function readArray(key: string): unknown[] | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return Array.isArray(data) ? data : null;
  } catch { return null; }
}

function loadOrder(key: string): Column[] {
  const saved = readArray(key);
  if (!saved) return columns;
  const ordered: Column[] = [];
  for (const item of saved) {
    const current = item === "gainPercent" ? "priceGain" : item === "forecastYield" ? "forecast" : item;
    if (typeof current === "string" && Object.hasOwn(labels, current) && !ordered.includes(current as Column))
      ordered.push(current as Column);
  }
  if (!ordered.includes("name")) ordered.unshift("name");
  if (!ordered.includes("totalReturn")) ordered.splice(ordered.indexOf("name") + 1, 0, "totalReturn");
  const indicators = (["cashYield", "ytm"] as const).filter(c => !ordered.includes(c));
  ordered.splice(ordered.indexOf("totalReturn") + 1, 0, ...indicators);
  return [...ordered, ...columns.filter(c => !ordered.includes(c))];
}

function loadPercentColumns(key: string): MoneyColumn[] {
  const saved = readArray(key);
  return saved ? columns.filter(hasModes).filter(c => saved.includes(c)) : [];
}

function storeColumns(key: string, value: Column[]) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* The current session remains usable. */ }
}

function formatted(value: number | null) {
  return value == null || !Number.isFinite(value) ? "—" : number.format(value);
}

function receiptCell(positions:PositionResult[], report:PortfolioPeriodResult, portfolio:BookPortfolio) {
  const {value, count} = knownSum(positions,"received");
  const receipts = holdingReceipts(portfolio, positions.map(p=>p.item),report.end.slice(0,7)).filter(r=>
    !r.kind?.includes("TAX") && (r.day ? r.day>=report.start && r.day<=report.end : r.month >= report.start.slice(0,7)));
  const display = <>{formatted(value)}{count>0 && count<positions.length && <small>по {count} из {positions.length}</small>}</>;
  if (!receipts.length) return display;
  return <details className="wealth-receipts" data-no-drag-scroll>
    <summary aria-label={"Выплаты за период " + formatted(value)}>{display}</summary>
    <ul tabIndex={0} aria-label="Выплаты по позиции">{receipts.map((r,index)=><li key={index}>
      {r.day ?? r.month} · {r.kind === "MANUAL" ? "Введённый факт" : r.kind?.includes("COUPON") ? "Купон" : r.kind?.includes("DIV") ? "Дивиденды" : "Выплата"} · {r.amount == null || !r.currency ? "—" : showMoney(Number(r.amount),r.currency.toUpperCase())}
    </li>)}</ul>
  </details>;
}

function positionCell(column: Exclude<Column,"name"|"totalReturn"|"income">, percent: boolean, rows: Holding[], portfolio: BookPortfolio,
  result: Performance, fx: Valuation, rubValue: number | null) {
  if (column === "ytm" || column === "cashYield") {
    const item = rows.length === 1 ? rows[0] : undefined;
    if (column === "ytm") return item?.assetKind === "Облигации" ? <BondYield item={item} observedAt={portfolio.source?.observed_at}/> : unavailable;
    if (!item?.currency || !(Number(item.price) > 0)) return unavailable;
    const bond = item.assetKind === "Облигации";
    if (bond && item.accrued == null) return unavailable;
    const price = Number(item.price) + (bond ? Number(item.accrued) : 0);
    const asOf = portfolio.source?.observed_at;
    const payouts = item.annualPayouts;
    if (!payouts || !asOf || Math.abs(Date.parse(payouts.asOf) - Date.parse(asOf)) > 7*86400000) return unavailable;
    const cash = fx.total(new Map(Object.entries(payouts.amounts).map(([code,n])=>[code,Number(n)]))), value = fx.convert(price, item.currency);
    return annualPercent(cash != null && value != null && value > 0 ? 100*cash/value : null);
  }
  if (column === "priceGain" || column === "forecast") {
    const metric = column === "priceGain" ? result.price : result.forecast;
    const value = percent ? metric.percent : metric.amount;
    return <span title={column === "forecast" && result.asOf ? "Календарь выплат на " + result.asOf : undefined}>{formatted(value)}</span>;
  }
  if (column === "valueRub") {
    if (!percent) return fx.plain(rubValue);
    return formatted(rubValue !== null && portfolio.totalRub > 0 ? 100 * rubValue / portfolio.totalRub : null);
  }
  if (!rows.length) return unavailable;
  if (column === "quantity") {
    if (rows.some(i => i.quantity == null)) return unavailable;
    if (rows[0].assetKind === "Деньги" && new Set(rows.map(i => i.name.split(" · ")[0])).size > 1)
      return <span title="Количество в разных валютах">Разные валюты</span>;
    return formatted(rows.reduce((sum, i) => sum + Number(i.quantity), 0));
  }
  if (percent) {
    const [item] = rows;
    if (rows.length !== 1 || !(Number(item.averagePrice) > 0) || item[column] == null) return unavailable;
    return formatted(100 * Number(item[column]) / Number(item.averagePrice));
  }
  let amount = 0, quantity = 0;
  for (const item of rows) {
    if (item[column] == null || !item.currency || item.quantity == null) return unavailable;
    const price = fx.convert(Number(item[column]), item.currency);
    if (price == null) return unavailable;
    const units = Number(item.quantity);
    amount += price * units;
    quantity += units;
  }
  return formatted(quantity ? amount / quantity : null);
}

interface CardProps {
  category:BookPortfolio;
  period:ResultPeriod;
  result:PortfolioPeriodResult;
}
export function AssetCategoryCard({category,period,result}: CardProps) {
  const fx=useValuation();
  const reduced=useReducedMotion();
  const [query,setQuery] = useState("");
  const [status,setStatus] = useState<PositionStatus|"all">("all");
  const [sort,setSort] = useState<ResultSort>("groups");
  const [detailId,setDetailId] = useState<string|null>(null);

  const [expanded,setExpanded]=useState<string[]>([]);
  const storageKey="wealth-column-order:"+category.id;
  const sizing = useTableColumns("wealth-holding-widths:"+category.id, key => window.matchMedia("(max-width:639px)").matches && (key==="name" || key==="totalReturn") ? (key==="name"?133:152) : defaultWidths[key as Column]);
  const [order,setOrder]=useState(()=>loadOrder(storageKey));
  const modeKey = "wealth-column-percent:" + category.id;
  const [percentColumns, setPercentColumns] = useState(() => loadPercentColumns(modeKey));
  function toggleMode(column: MoneyColumn) {
    const next = percentColumns.includes(column) ? percentColumns.filter(c => c !== column) : [...percentColumns, column];
    setPercentColumns(next);
    storeColumns(modeKey, next);
  }
  const gesture=useRef<{source:Column;x:number;active:boolean}|null>(null);
  const suppressClick=useRef(false);
  const [target,setTarget]=useState<Column|null>(null);
  function move(from:Column,to:Column) {
    if (from===to) return;
    const next=order.filter(c=>c!==from);
    next.splice(order.indexOf(to),0,from);
    setOrder(next);
    storeColumns(storageKey, next);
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
  const allocation = useMemo(()=>bookAllocation([category]),[category]);
  const slices=allocation.filter(g=>g.totalRub>0);
  const sliceTotal = slices.reduce((sum,slice)=>sum+slice.totalRub,0);
  const needle=query.trim().toLocaleLowerCase("ru");
  const all = result.positions;
  const selected = useMemo(()=>orderPositions(all.filter(p=>(status==="all" || p.status===status) &&
    p.item.name.toLocaleLowerCase("ru").includes(needle)),sort),[all,status,needle,sort]);
  const counts = {all:all.length, positive:0,negative:0,zero:0,unknown:0};
  for(const p of all) counts[p.status]++;
  const selection = knownSum(selected,"amount");
  const filtered = status!=="all" || !!needle;
  const compactList = filtered || sort!=="groups";
  const groups = [...allocation];
  for(const p of all) {
    const kind=p.item.assetKind ?? "Вид не определён";
    if (!groups.some(g=>g.title===kind)) groups.push({id:kind,title:kind,items:[],totalRub:0,color:"#94a3b8"});
  }
  const active = all.find(p=>p.item.id===detailId);
  const leaders = useMemo(()=>[
    ...orderPositions(all.filter(p=>p.status==="negative"),"loss").slice(0,2),
    ...orderPositions(all.filter(p=>p.status==="positive"),"gain").slice(0,2)
  ],[all]);
  function renderPosition(p:PositionResult) {
    const i = p.item;
    const perf = holdingPerformance(category,[i],fx.convert);
    return <tr key={i.id} data-position={i.id} data-status={p.status} className="wealth-child h-11 border-b border-slate-800">{order.map(c=>{
      if (c==="name") return <motion.th key={c} layout={reduced?false:"position"} layoutDependency={order} scope="row">
        {i.name}{p.closed && <small className="block text-slate-400">Закрыта</small>}
        <small className="wealth-mobile-position-sub">Стоимость {p.closed ? showMoney(0,fx.currency) : i.unpriced ? "—" : fx.money(i.valueRub)}</small>
        {!category.source && <><small className="block text-slate-400">{i.metric}</small><AssetItemSideMetrics item={i}/></>}
      </motion.th>;
      let content;
      if (c==="totalReturn") content = <button type="button" className="wealth-period-value" data-status={p.status} aria-label={"Результат "+i.name}
        onClick={()=>setDetailId(i.id)}><strong>{showMoney(p.amount,result.currency,true)}</strong><small>{statusNames[p.status]}</small>
        {p.percent!=null && <small>{showNumber(p.percent,true)} % · {p.method}</small>}
        <small className="wealth-mobile-position-sub">Выплаты {showMoney(p.received,result.currency)}</small></button>;
      else if (c==="income") content=receiptCell([p],result,category);
      else content=positionCell(c,hasModes(c)&&percentColumns.includes(c),[i],category,perf,fx,i.unpriced?null:i.valueRub);
      return <motion.td key={c} data-column={c} layout={reduced?false:"position"} layoutDependency={order}>{content}</motion.td>;
    })}</tr>;
  }
  return <article className="glass-card min-w-0 p-4 md:p-6">
    <header className="wealth-portfolio-header">
      <h3 className="text-lg font-semibold">{category.title}</h3>
      <strong className="text-xl tabular-nums text-cyan-300">{fx.money(category.totalRub)}</strong>
      <div className="wealth-portfolio-overview">
        {slices.length > 0 && <div role="img" aria-label={"Распределение портфеля "+category.title} className="wealth-portfolio-donut">
          <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={slices} dataKey="totalRub" nameKey="title" innerRadius="65%" outerRadius="95%" isAnimationActive={false}>
            {slices.map(g=><Cell key={g.id} fill={g.color}/>)}</Pie>
            <Tooltip allowEscapeViewBox={{x:true,y:true}} wrapperStyle={{zIndex:30,pointerEvents:"none"}}
              content={<DonutTooltip formatValue={value => fx.money(value) + " · " + number.format(100 * value / sliceTotal) + " %"} />} />
          </PieChart></ResponsiveContainer>
        </div>}
        <PerformanceSummary portfolios={[category]} reports={[result]} period={period}/>
      </div>
    </header>
    {leaders.length>0 && <section className="wealth-leaders" aria-label="Вклад позиций в результат">
      <h4>Вклад в результат</h4><ul>{leaders.map(p=><li key={p.item.id}>
        <button type="button" onClick={()=>setDetailId(p.item.id)}><span>{p.item.name}</span><strong data-status={p.status}>{showMoney(p.amount,result.currency,true)}</strong></button>
      </li>)}</ul>
    </section>}
    <div role="group" aria-label="Результат позиций" className="wealth-result-filters">{(Object.keys(statusNames) as (PositionStatus|"all")[]).map(key=>
      <button key={key} type="button" aria-pressed={status===key} onClick={()=>setStatus(key)}>{statusNames[key]} <span>{counts[key]}</span></button>
    )}</div>
    <details className="my-2 text-xs text-slate-400"><summary className="cursor-pointer py-1 text-cyan-300">Поиск и фильтры</summary>
      <div className="wealth-result-search">
        <input type="search" aria-label="Поиск по названию" placeholder="Найти по названию" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label="Сортировка позиций" value={sort} onChange={e=>setSort(e.target.value as ResultSort)}>
          <option value="groups">По классам активов</option>
          <option value="gain">Больше заработал, {moneyUnit(result.currency)}</option><option value="loss">Больше потерял, {moneyUnit(result.currency)}</option>
          <option value="rate">По доходности за период</option><option value="size">Сначала крупные</option><option value="small">Сначала мелкие</option>
          <option value="name">По названию</option>
        </select>
      </div>
    </details>
    <div className="wealth-selection-total"><span>{shortDay(result.start)} — {shortDay(result.end)}</span>
      {filtered && <strong>Итог выборки {showMoney(selection.value,result.currency,true)} · по {selection.count} из {selection.total}</strong>}
    </div>
    <DragScrollArea role="region" label={"Прокрутка позиций "+category.title} className="wealth-holdings max-h-[27.5rem] max-w-full overflow-auto rounded-xl border border-slate-800 focus-visible:outline-cyan-400">
      <table aria-label={"Позиции портфеля "+category.title} className="table-fixed text-xs tabular-nums sm:text-sm" style={{width:order.reduce((sum,c)=>sum+sizing.width(c),0)}}>
        <colgroup>{order.map(c=><col key={c} style={{width:sizing.width(c)}}/>)}</colgroup>
        <thead className="sticky top-0 z-10 bg-slate-950 text-slate-300"><tr>{order.map(c => {
          const monetary = hasModes(c);
          const percent = monetary && percentColumns.includes(c);
          const manualBasis = !category.source && (c === "priceGain" || c === "forecast");
          const percentUnit = c === "forecast" ? "% годовых" : c === "valueRub" ? "% портфеля" : manualBasis ? "% к вложениям" : "% к покупке";
          const unit = percent ? percentUnit : fx.currency;
          const basis = monetary ? (manualBasis ? "Доля от подтверждённых вложений за вычетом изъятий" : percentBasis[c]) : "";
          const hint = monetary ? basis + ". Нажми для переключения суммы и процентов. " :
            c === "totalReturn" ? "Фактический результат за выбранный период; нажми на сумму в строке для расшифровки. " : c === "ytm" ? "Эффективная годовая ставка по известным купонам и номиналу от текущей цены с НКД. " :
            c === "cashYield" ? "Выплаты на одну бумагу за последние 12 месяцев по календарю эмитента / текущая цена. " : "";
          return <motion.th layout={reduced?false:"position"} layoutDependency={order} transition={{duration:0.2}} key={c} scope="col" data-column={c}
            data-mode={monetary ? (percent ? "percent" : "amount") : undefined} data-target={target===c || undefined}>
            <button type="button" aria-label={labels[c]} aria-description={monetary ? (unit + ". " + hint) : undefined} title={hint+"Перетащить столбец · Alt + ← / →"} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" aria-pressed={monetary ? percent : undefined}
              onKeyDown={e=>{if (e.altKey && (e.key==="ArrowLeft" || e.key==="ArrowRight")) {e.preventDefault();const to=order[order.indexOf(c)+(e.key==="ArrowLeft"?-1:1)];if(to) move(c,to);}}}
              onPointerDown={e=>{if (!e.isPrimary || e.button!==0) return;gesture.current={source:c,x:e.clientX,active:false};suppressClick.current=false;e.currentTarget.setPointerCapture(e.pointerId);}}
              onPointerMove={e=>{const g=gesture.current;if(!g) return;if(Math.abs(e.clientX-g.x)>6) g.active=true;if(g.active) setTarget(hit(e,true)??null);}}
              onPointerCancel={()=>{gesture.current=null;setTarget(null);}}
              onPointerUp={e=>{const g=gesture.current;if(g?.active) {move(g.source,hit(e)??c);suppressClick.current=true;}gesture.current=null;setTarget(null);}}
              onClick={e=>{if(monetary && (!suppressClick.current || e.detail===0)) toggleMode(c);suppressClick.current=false;}}>
              {labels[c]}{(monetary || c==="income" || c==="totalReturn") && <span className="wealth-column-unit" aria-hidden>{unit}</span>}
            </button>
            {sizing.handle(c,labels[c])}
          </motion.th>;
        })}</tr></thead>
        {compactList ? <tbody>{selected.length ? selected.map(renderPosition) : <tr><td colSpan={order.length} className="p-3 text-left text-slate-400">Нет подходящих позиций за период.</td></tr>}</tbody> : groups.map(group=>{
          const positions=all.filter(p=>(p.item.assetKind ?? "Вид не определён")===group.title);
          const rows=positions.map(p=>p.item);
          const open=expanded.includes(group.id);
          const groupPerformance=holdingPerformance(category,rows,fx.convert);
          const total=knownSum(positions,"amount");
          return <tbody key={group.id}>
            <tr className="wealth-subtotal">{order.map(c=>c==="name"?
              <th scope="row" key={c}><button type="button" aria-expanded={open} onClick={()=>setExpanded(ids=>ids.includes(group.id)?ids.filter(id=>id!==group.id):[...ids,group.id])}>
                <span aria-hidden style={{color:group.color}}><i className="wealth-chevron"/></span> {group.title} · {rows.length}
              </button></th>:
              <td key={c} data-column={c}>{c==="totalReturn" ? <>{showMoney(total.value,result.currency,true)}{total.count<total.total && <small>по {total.count} из {total.total}</small>}</> :
                c==="income" ? receiptCell(positions,result,category) : positionCell(c,hasModes(c) && percentColumns.includes(c),rows,category,groupPerformance,fx,group.totalRub)}</td>)}</tr>
            {open && !rows.length && <tr><td colSpan={order.length}>Брокер передал только общую оценку.</td></tr>}
            {open && positions.map(renderPosition)}
          </tbody>;
        })}
      </table>
    </DragScrollArea>
    {active && <PositionResultDialog position={active} report={result} accountName={category.title} isBroker={category.source?.origin==="broker"}
      forecast={active.closed ? null : holdingPerformance(category,[active.item],fx.convert).forecast.amount}
      observedAt={category.source?.observed_at} dismiss={()=>setDetailId(null)}/>}
  </article>;
}
