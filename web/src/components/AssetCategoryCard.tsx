import { formatRub } from "../utils/format";
import { useAssetList } from "./assets/AssetListTools";
import { stamp } from "./assets/BankBalances";
import type { BookPortfolio, Holding } from "./assets/portfolioBook";

const number = new Intl.NumberFormat("ru-RU", {maximumFractionDigits:6});
export function AssetCategoryCard({category}: {category:BookPortfolio}) {
  const list = useAssetList();
  const rows = list.rows<Holding>(category.items,i=>i.name,i=>i.valueRub);
  return <article className="glass-card min-w-0 p-4 md:p-6">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="break-words text-lg font-semibold">{category.title}</h3>
      <strong className="tabular-nums text-cyan-300">{formatRub(category.totalRub)}</strong>
    </div>
    {category.observed && <p className="mt-1 text-xs text-slate-400">Данные на {stamp(category.observed)} МСК</p>}
    {list.controls}
    <div className="max-h-[27.5rem] overflow-y-auto">
      <table className="w-full table-fixed border-collapse text-xs tabular-nums sm:text-sm" aria-label={"Позиции портфеля "+category.title}>
        <thead className="sticky top-0 bg-slate-950 text-slate-400"><tr>
          {["Позиция","Цена за шт.","Стоимость","Доля"].map((s,i)=><th key={s} scope="col" className={i===0?"w-[38%] text-left":i===3?"w-[13%] text-right":"text-right"}>{s}</th>)}
        </tr></thead>
        <tbody>{rows.map(i=><tr key={i.id} className="h-11 border-t border-slate-800 [overflow-wrap:anywhere]">
          <th scope="row" className="pr-1 text-left font-medium">{i.name}<small className="block text-slate-400">{i.assetKind}{i.quantity ? " · "+number.format(Number(i.quantity))+(i.assetKind === "Деньги" ? "" : " шт.") : ""}</small></th>
          <td className="text-right">{i.price!=null && i.currency ? number.format(Number(i.price))+" "+i.currency.toUpperCase() : "—"}</td>
          <td className="text-right">{i.unpriced ? "—" : formatRub(i.valueRub)}</td>
          <td className="text-right">{category.totalRub && !i.unpriced ? (100*i.valueRub/category.totalRub).toLocaleString("ru-RU",{maximumFractionDigits:1})+"%" : "—"}</td>
        </tr>)}</tbody>
      </table>
      {!rows.length && <p className="py-4 text-sm text-slate-400">{category.items.length ? "Нет совпадений" : "Нет позиций"}</p>}
    </div>
  </article>;
}
