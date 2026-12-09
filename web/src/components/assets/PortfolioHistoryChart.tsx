import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useValuation } from "../../context/ValuationContext";
import { formatAxisTick } from "../../utils/format";
import type { BookPortfolio } from "./portfolioBook";
import { portfolioHistory, type HistoryMetric, type HistoryPoint, type HistoryRange } from "./portfolioHistory";

const ranges = {month:"30 дней",quarter:"90 дней",year:"Год",all:"Всё время"} as const;
const metrics = {total:"Полная стоимость",assets:"Цена активов",payouts:"Выплаты"} as const;
const colors={total:"#67e8f9",assets:"#a5b4fc",payouts:"#fcd34d"} as const;
const isoDate = (day: string) => day.split("-").reverse().join(".");
const ticks = new Intl.DateTimeFormat("ru-RU",{day:"numeric",month:"short",timeZone:"UTC"});

export function PortfolioHistoryChart({ portfolios }: {portfolios: BookPortfolio[]}) {
  const {currency} = useValuation();
  const [range,setRange] = useState<HistoryRange>("month");
  const [metric,setMetric] = useState<HistoryMetric>("total");
  const [account,setAccount] = useState("");
  const sources = useMemo(()=>portfolios.flatMap(p=>p.source?.origin==="broker" ? [p.source] : []),[portfolios]);
  const selected = sources.find(source=>source.id===account);
  const {start,points} = useMemo(()=>portfolioHistory(selected?[selected]:sources,currency,range),[sources,selected,currency,range]);
  const number = useMemo(()=>new Intl.NumberFormat("ru-RU",{style:"currency",currency,maximumFractionDigits:2}),[currency]);
  const describe = (value:number|null) => value==null ? "Нет данных" : number.format(value);
  const button = "min-h-9 rounded-md px-2 text-xs text-slate-300 aria-pressed:bg-slate-700 aria-pressed:text-white focus-visible:outline-cyan-300";
  const hasData = points.some(point=>point[metric]!=null);
  return <section className="glass-card min-w-0 p-4 md:p-6" aria-label="Динамика стоимости портфеля">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <h2 className="text-lg font-semibold">Динамика стоимости портфеля</h2>
      <div className="flex min-w-0 flex-wrap gap-2">
        <div aria-label="Масштаб графика" role="group" className="flex flex-wrap gap-1 rounded-lg bg-slate-950/60 p-1">
          {(Object.entries(ranges) as [HistoryRange,string][]).map(([key,label])=>
            <button key={key} type="button" className={button} aria-pressed={key===range} onClick={()=>setRange(key)}>{label}</button>)}
        </div>
        <div aria-label="Показатель графика" role="group" className="flex flex-wrap gap-1 rounded-lg bg-slate-950/60 p-1">
          {(Object.entries(metrics) as [HistoryMetric,string][]).map(([key,label])=>
            <button key={key} type="button" className={button} aria-pressed={key===metric} onClick={()=>setMetric(key)}>{label}</button>)}
        </div>
      </div>
    </div>
    {sources.length > 1 && <label className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
      Портфель <select className="min-w-0 max-w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
        value={selected?.id ?? ""} onChange={event=>setAccount(event.target.value)}>
        <option value="">Все брокерские счета</option>
        {sources.map(source=><option key={source.id} value={source.id}>{source.name}</option>)}
      </select>
    </label>}
    <p className="mt-3 text-xs text-slate-400">
      {selected?.name ?? "Брокерские счета"} · стоимость бумаг с НКД и полученные выплаты до налогов
      {start && " с "+isoDate(start)}. Денежный остаток показан в блоке счетов.
    </p>
    {hasData ? <div className="mt-3 h-60 min-w-0 md:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} accessibilityLayer margin={{top:12,bottom:2,right:12,left:0}}>
          <CartesianGrid stroke="#273549" vertical={false} />
          <XAxis type="number" dataKey="timestamp" domain={["dataMin","dataMax"]} tickCount={5} minTickGap={24}
            tickFormatter={value=>ticks.format(value)} tick={{fontSize:10,fill:"#a8b5c8"}}/>
          <YAxis width={54} domain={["auto","auto"]} tickFormatter={formatAxisTick} tick={{fontSize:10,fill:"#a8b5c8"}}/>
          <Tooltip trigger={window.matchMedia("(hover: none)").matches ? "click" : "hover"} filterNull={false} cursor={{stroke:"#64748b",strokeDasharray:"3 3"}} content={({active,payload})=>{
            const point = payload?.[0]?.payload as HistoryPoint|undefined;
            return active && point ? <div role="status" className="max-w-[14rem] rounded-lg border border-slate-600 bg-slate-950 p-3 text-xs shadow-lg">
              <strong>{isoDate(point.day)}</strong>
              <dl className="mt-2 grid grid-cols-[auto_auto] gap-x-3 gap-y-1 tabular-nums">
                {(Object.entries(metrics) as [HistoryMetric,string][]).map(([key,label])=>
                  <div key={key} className="contents"><dt className="text-slate-300">{label}</dt><dd className="text-right">{describe(point[key])}</dd></div>)}
              </dl>
            </div> : null;
          }}/>
          <Line dataKey={metric} type="linear" stroke={colors[metric]} strokeWidth={2}
            dot={points.filter(point=>point[metric]!=null).length<=35 ? {r:2} : false}
            activeDot={{r:5}} connectNulls={false} isAnimationActive={false}/>
        </LineChart>
      </ResponsiveContainer>
    </div> : <p className="py-8 text-sm text-slate-300">За выбранный период пока нет подтверждённых данных для этого показателя.</p>}
  </section>;
}
