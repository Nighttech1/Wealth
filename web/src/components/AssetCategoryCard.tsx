import { useRef, useState, type PointerEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { useValuation } from "../context/ValuationContext";
import { useAssetList } from "./assets/AssetListTools";
import { bookAllocation, type BookPortfolio, type Holding } from "./assets/portfolioBook";
import { AssetItemSideMetrics } from "./assets/AssetItemSideMetrics";
import { holdingPerformance, holdingReceipts } from "./assets/portfolioPerformance";
import { DragScrollArea } from "./ui/DragScrollArea";
import { useTableColumns } from "./ui/useTableColumns";
import { annualMoneyWeightedRate, annualPercent } from "./assets/annualInvestmentReturn";
import { DonutTooltip } from "./charts/DonutTooltip";
import { PerformanceSummary } from "./assets/PerformanceSummary";

const labels = {
  name: "Позиция", totalReturn: "Полная доходность", quantity: "Кол-во",
  cashYield: "Доход выплат за 12 мес.", ytm: "К погашению (YTM)",
  averagePrice: "Средняя покупка", price: "Цена сейчас", valueRub: "Стоимость",
  priceGain: "Прирост", income: "Прибыль (факт)", forecast: "Прогноз выплат за год",
};
type Column = keyof typeof labels;
type MoneyColumn = Exclude<Column, "name" | "quantity" | "ytm" | "cashYield">;
const columns = Object.keys(labels) as Column[];
const defaultWidths: Record<Column, number> = {
  cashYield: 148, ytm: 142, name: 196, totalReturn: 176, quantity: 96, averagePrice: 140, price: 128,
  valueRub: 140, priceGain: 140, income: 188, forecast: 156,
};
const hasModes = (column: Column): column is MoneyColumn => column !== "name" && column !== "quantity" && column !== "ytm" && column !== "cashYield";
const percentBasis: Record<MoneyColumn, string> = {
  totalReturn: "Полная доходность в процентах от стоимости покупки открытой позиции",
  averagePrice: "Средняя цена покупки принята за 100%",
  price: "Текущая цена в процентах от средней цены покупки",
  valueRub: "Доля в текущей стоимости портфеля",
  priceGain: "Изменение цены в процентах от стоимости покупки открытой позиции",
  income: "Полученные выплаты за вычетом удержаний в процентах от стоимости покупки открытой позиции",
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
  if (!ordered.includes("quantity")) ordered.splice(ordered.indexOf("name") + 1, 0, "quantity");
  if (!ordered.includes("totalReturn")) ordered.splice(ordered.indexOf("name") + 1, 0, "totalReturn");
  const indicators = (["cashYield", "ytm"] as const).filter(c => !ordered.includes(c));
  ordered.splice(ordered.indexOf("totalReturn") + 1, 0, ...indicators);
  return [...ordered, ...columns.filter(c => !ordered.includes(c))];
}

function loadPercentColumns(key: string): MoneyColumn[] {
  const saved = readArray(key);
  return saved ? columns.filter(hasModes).filter(c => saved.includes(c)) : ["totalReturn"];
}

function storeColumns(key: string, value: Column[]) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* The current session remains usable. */ }
}

function formatted(value: number | null) {
  return value == null || !Number.isFinite(value) ? "—" : number.format(value);
}

function performanceCell(column: "totalReturn" | "priceGain" | "income" | "forecast", asPercent: boolean,
  result: Performance, portfolio: BookPortfolio, rows: Holding[], fx: Valuation) {
  const metric = {totalReturn: result.total, priceGain: result.price, income: result.actual, forecast: result.forecast}[column];
  const value = asPercent ? metric.percent : metric.amount;
  const display = formatted(value);
  if (column === "income") {
    const receipts = holdingReceipts(portfolio, rows);
    if (receipts.length) return <details className="wealth-receipts" data-no-drag-scroll>
      <summary aria-label={"Расшифровка прибыли " + display}>{display}</summary>
      <ul tabIndex={0} aria-label="Выплаты по позиции">{receipts.map((r, index) => <li key={index}>{r.day ?? r.month} · {r.kind === "MANUAL" ? "Введённый факт" : r.kind?.includes("TAX") ? "Налог" : r.kind?.includes("COUPON") ? "Купон" : r.kind?.includes("DIV") ? "Дивиденды" : "Выплата"} · {fx.plain(r.amount == null ? null : Number(r.amount), r.currency ?? "")}</li>)}</ul>
    </details>;
  }
  if (value == null) return unavailable;
  if (column === "priceGain") return <span className={value < 0 ? "text-rose-300" : value > 0 ? "text-emerald-300" : undefined}>{display}</span>;
  return column === "forecast" && result.asOf ? <span title={"Календарь выплат на " + result.asOf}>{display}</span> : display;
}

function positionCell(column: Exclude<Column,"name">, percent: boolean, rows: Holding[], portfolio: BookPortfolio,
  result: Performance, fx: Valuation, rubValue: number | null) {
  if (column === "ytm" || column === "cashYield") {
    const item = rows.length === 1 ? rows[0] : undefined;
    if (!item?.currency || !(Number(item.price) > 0)) return unavailable;
    const bond = item.assetKind === "Облигации";
    if (bond && item.accrued == null) return unavailable;
    const price = Number(item.price) + (bond ? Number(item.accrued) : 0);
    const asOf = portfolio.source?.observed_at;
    if (column === "ytm") {
      const projection = item.bondProjection;
      const terms = projection?.terms;
      if (!asOf || !projection || !terms || terms.currency.toUpperCase() !== item.currency.toUpperCase()) return unavailable;
      const rate = annualMoneyWeightedRate([{day:projection.asOf, amount:-price},
        ...terms.payments.map(p => ({day:p.day,amount:Number(p.amount)}))]);
      return <span title={"Годовых до " + terms.maturity + " по цене с НКД на " + projection.asOf + ", до налогов и комиссий"}>{annualPercent(rate)}</span>;
    }
    const payouts = item.annualPayouts;
    if (!payouts || !asOf || Math.abs(Date.parse(payouts.asOf) - Date.parse(asOf)) > 7*86400000) return unavailable;
    const cash = fx.total(new Map(Object.entries(payouts.amounts).map(([code,n])=>[code,Number(n)]))), value = fx.convert(price, item.currency);
    return annualPercent(cash != null && value != null && value > 0 ? 100*cash/value : null);
  }
  if (column === "totalReturn" || column === "priceGain" || column === "income" || column === "forecast")
    return performanceCell(column, percent, result, portfolio, rows, fx);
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

export function AssetCategoryCard({category}: {category:BookPortfolio}) {
  const fx=useValuation();
  const list=useAssetList({value: "gain", label: "По приросту, сначала выше"}), reduced=useReducedMotion();
  const [expanded,setExpanded]=useState<string[]>([]);
  const storageKey="wealth-column-order:"+category.id;
  const sizing = useTableColumns("wealth-holding-widths:"+category.id, key => defaultWidths[key as Column]);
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
  const groups=bookAllocation([category]);
  const slices=groups.filter(g=>g.totalRub>0);
  const ordered=list.rows<Holding>(category.items,i=>i.name,i=>i.valueRub);
  const performance = new Map(ordered.map(item => [item.id, holdingPerformance(category, [item], fx.convert)]));
  if (list.order === "gain") ordered.sort((a, b) => {
    const left = performance.get(a.id)!.price.percent;
    const right = performance.get(b.id)!.price.percent;
    if (left === right) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    return right - left;
  });
  const sliceTotal = slices.reduce((sum, slice) => sum + slice.totalRub, 0);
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
        <PerformanceSummary portfolios={[category]}/>
      </div>
    </header>
    {list.controls}
    <DragScrollArea role="region" label={"Прокрутка позиций "+category.title} className="wealth-holdings max-h-[27.5rem] max-w-full overflow-auto rounded-xl border border-slate-800 focus-visible:outline-cyan-400">
      <table aria-label={"Позиции портфеля "+category.title} className="table-fixed text-xs tabular-nums sm:text-sm" style={{width:order.reduce((sum,c)=>sum+sizing.width(c),0)}}>
        <colgroup>{order.map(c=><col key={c} style={{width:sizing.width(c)}}/>)}</colgroup>
        <thead className="sticky top-0 z-10 bg-slate-950 text-slate-300"><tr>{order.map(c => {
          const monetary = hasModes(c);
          const percent = monetary && percentColumns.includes(c);
          const manualBasis = !category.source && (c === "totalReturn" || c === "priceGain" || c === "income" || c === "forecast");
          const percentUnit = c === "forecast" ? "% годовых" : c === "valueRub" ? "% портфеля" : manualBasis ? "% к вложениям" : "% к покупке";
          const unit = percent ? percentUnit : fx.currency;
          const basis = monetary ? (manualBasis ? "Доля от подтверждённых вложений за вычетом изъятий" : percentBasis[c]) : "";
          const hint = monetary ? basis + ". Нажми для переключения суммы и процентов. " :
            c === "ytm" ? "Эффективная годовая ставка по известным купонам и номиналу от текущей цены с НКД. " :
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
              {labels[c]}{monetary && <span className="wealth-column-unit" aria-hidden>{unit}</span>}
            </button>
            {sizing.handle(c,labels[c])}
          </motion.th>;
        })}</tr></thead>
        {groups.map(group=>{
          const rows=ordered.filter(i=>i.assetKind===group.title);
          if(group.items.length && !rows.length) return null;
          const open=expanded.includes(group.id) || list.filtered;
          const groupPerformance = holdingPerformance(category, rows, fx.convert);
          const rubValue = list.filtered && rows.length
            ? rows.some(i => i.unpriced) ? null : rows.reduce((sum, i) => sum + i.valueRub, 0)
            : group.totalRub;
          return <tbody key={group.id}>
            <tr className="wealth-subtotal">{order.map(c=>c==="name"?
              <th scope="row" key={c}><button type="button" aria-expanded={open} onClick={()=>setExpanded(ids=>ids.includes(group.id)?ids.filter(id=>id!==group.id):[...ids,group.id])}>
                <span aria-hidden style={{color:group.color}}><i className="wealth-chevron"/></span> {group.title} · {rows.length}
              </button></th>:
              <td key={c} data-column={c}>{positionCell(c, hasModes(c) && percentColumns.includes(c), rows, category, groupPerformance, fx, rubValue)}</td>)}</tr>
            {open && !rows.length && <tr><td colSpan={order.length}>Брокер передал только общую оценку.</td></tr>}
            {open && rows.map(i=><tr key={i.id} data-position={i.id} className="wealth-child h-11 border-b border-slate-800">
              {order.map(c=>c==="name"?<motion.th key={c} layout={reduced?false:"position"} layoutDependency={order} scope="row">{i.name}{!category.source && <><small className="block text-slate-400">{i.metric}</small><AssetItemSideMetrics item={i}/></>}</motion.th>:<motion.td data-column={c} key={c} layout={reduced?false:"position"} layoutDependency={order}>{positionCell(c, hasModes(c) && percentColumns.includes(c), [i], category, performance.get(i.id)!, fx, i.unpriced ? null : i.valueRub)}</motion.td>)}
            </tr>)}
          </tbody>;
        })}
      </table>
    </DragScrollArea>
  </article>;
}
