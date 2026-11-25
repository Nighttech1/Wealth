import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Link } from "react-router-dom";
import { formatRub } from "../../utils/format";
import { stamp, type Balance } from "./BankBalances";
import { useAssetList } from "./AssetListTools";

const colors = ["#51ddda", "#8fa8ff", "#ffc880", "#b49aea", "#a6d98b", "#ec94ac", "#88b9d2"];
const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 6 });

function PortfolioHoldings({ account, positions }: { account: string; positions: NonNullable<Balance["positions"]> }) {
  const [sort, setSort] = useState<{ field: "name" | "quantity"; descending: boolean } | null>(null);
  const ordered = [...positions];
  if (sort) {
    ordered.sort((a, b) => {
      const difference = sort.field === "quantity" ? Number(a.quantity) - Number(b.quantity)
        : (a.instrument || a.kind).localeCompare(b.instrument || b.kind, "ru");
      return sort.descending ? -difference : difference;
    });
  }
  function column(field: "name" | "quantity", label: string) {
    const direction = sort?.field === field ? (sort.descending ? "descending" : "ascending") : "none";
    return <th scope="col" aria-sort={direction} className={field === "name" ? "text-left" : "text-right"}>
      <button type="button" className="whitespace-nowrap py-2 font-medium hover:text-cyan-300"
        onClick={() => setSort({ field, descending: sort?.field === field ? !sort.descending : field === "quantity" })}>
        {label}<span aria-hidden className="ml-1 text-slate-500">{direction === "none" ? "↕" : direction === "descending" ? "↓" : "↑"}</span>
      </button>
    </th>;
  }
  return <details className="ml-5 mt-2 text-sm">
    <summary className="cursor-pointer text-cyan-300">Состав портфеля · {positions.length}</summary>
    <div className="mt-2 min-w-0 overflow-x-auto">
      <table aria-label={`Состав портфеля ${account}`} className="w-full text-xs tabular-nums">
        <thead className="border-b border-slate-700 text-slate-400"><tr>
          {column("name", "Инструмент")}{column("quantity", "Количество")}<th scope="col" className="pl-3 text-right font-medium">Цена за шт.</th>
        </tr></thead>
        <tbody className="divide-y divide-slate-800">
          {ordered.map((p, i) => <tr key={i} className="hover:bg-slate-900/60">
            <th scope="row" className="py-1.5 pr-2 text-left font-medium">{p.instrument || p.kind}</th>
            <td className="whitespace-nowrap text-right">{number.format(Number(p.quantity))}</td>
            <td className="whitespace-nowrap pl-3 text-right text-slate-300">
              {p.price !== null && p.currency ? number.format(Number(p.price)) + " " + p.currency.toUpperCase() : "—"}
            </td>
          </tr>)}
        </tbody>
      </table>
    </div>
  </details>;
}

export function AccountsOverview({ sources, status }: { sources: Balance[]; status: string }) {
  const list = useAssetList();
  const reduced = useReducedMotion();
  const [focus, setFocus] = useState<string | null>(null);
  const rows = list.rows(sources, s => s.name, s => Number(s.amount));
  const active = rows.find(s => s.id === focus);
  const included = sources.filter(s => s.asset_id !== "@skip");
  const total = included.reduce((sum, s) => sum + Number(s.amount), 0);
  const positive = included.reduce((sum, s) => sum + Math.max(0, Number(s.amount)), 0);
  const color = (s: Balance) => colors[sources.indexOf(s) % colors.length];
  let offset = 0;
  return <section aria-label="Банковские счета" className="glass-card my-5 p-5 md:p-7">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-2xl font-semibold tracking-tight">Банковские счета</h2>
      <Link className="text-sm text-cyan-300 underline" to="/settings#account-mapping">Настроить учёт</Link>
    </div>
    {status && <p role="status" className="mt-2 text-sm">{status}</p>}
    <div className="grid min-w-0 gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="flex flex-col items-center justify-start pt-4">
        <div className="relative aspect-square w-48 lg:w-56" role="img" aria-label={"Остатки по счетам, всего " + formatRub(total)}>
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
            <circle cx="50" cy="50" r="43" fill="none" stroke="#263345" strokeWidth="9" />
            {included.filter(s => Number(s.amount) > 0).map(s => {
              const share = 100 * Number(s.amount) / positive;
              const start = offset;
              offset += share;
              const arc = Math.max(share * 0.8, share - 0.75);
              return <motion.circle key={s.id} cx="50" cy="50" r="43" pathLength="100" fill="none" stroke={color(s)}
                strokeWidth="9" strokeDasharray={arc + " " + (100 - arc)} strokeDashoffset={-start}
                initial={false} animate={{ opacity: active && active.id !== s.id ? 0.28 : 1 }}
                transition={{ duration: reduced ? 0 : 0.18 }} />;
            })}
          </svg>
          <div aria-hidden className="pointer-events-none absolute inset-[18%] flex flex-col items-center justify-center text-center">
            <span className="line-clamp-2 text-xs text-slate-300">{active?.name ?? "Учтено на счетах"}</span>
            <strong className="mt-1 text-lg tabular-nums text-white">{status && !sources.length ? "—" : formatRub(active ? Number(active.amount) : total)}</strong>
          </div>
        </div>
        {included.some(s => Number(s.amount) < 0) && <p className="text-xs text-slate-400">Секторы показывают положительные остатки. Итог включает отрицательные.</p>}
      </div>
      <div className="min-w-0">{list.controls}
        {rows.map(s => <div key={s.id} className="border-t border-slate-700/70 py-3" onMouseEnter={() => setFocus(s.id)} onMouseLeave={() => setFocus(null)}
          onFocus={() => setFocus(s.id)} onBlur={() => setFocus(null)}>
          <div className="grid grid-cols-[.65rem_minmax(0,1fr)_auto] items-baseline gap-x-3">
            <span className="h-2.5 w-2.5 rounded-full" style={{backgroundColor:color(s)}} />
            <strong className="break-words text-base">{s.name}</strong><strong className="whitespace-nowrap tabular-nums">{formatRub(Number(s.amount))}</strong>
            <p className="col-start-2 text-xs text-slate-400">{s.origin === "broker" ? "Т-Инвестиции" : "Банковское SMS"} · {stamp(s.observed_at)} МСК{Date.now()-Date.parse(s.observed_at)>86400000 ? " · старше суток" : ""}</p>
            <span className="text-right text-xs text-slate-300">{s.asset_id === "@skip" ? "Исключён" : Number(s.amount) > 0 && positive ? number.format(Math.round(1000 * Number(s.amount) / positive) / 10) + "%" : "—"}</span>
          </div>
          {!!s.positions?.length && <PortfolioHoldings account={s.name} positions={s.positions} />}
        </div>)}
        {!status && !rows.length && <p className="py-3">{sources.length ? "Нет счетов по фильтру." : "Пока нет подтверждённых остатков."}</p>}
        {!status && <p className="mt-3 text-xs text-slate-400">{[["vtb","ВТБ"],["tbank","Т-Банк"]].filter(([id])=>!sources.some(s=>s.origin===id)).map(([,name])=>name+" · нет остатка в SMS").join(" / ")}</p>}
      </div>
    </div>
  </section>;
}
