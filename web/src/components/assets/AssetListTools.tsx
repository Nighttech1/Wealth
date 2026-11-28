import { useState } from "react";

export function useAssetList(extraSort?: {value:string; label:string}) {
  const [query, setQuery] = useState("");
  const [sign, setSign] = useState("");
  const [order, setOrder] = useState("");
  const field = "min-h-9 min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-slate-200";
  function rows<T>(items: T[], name: (v:T)=>string, value: (v:T)=>number) {
    const list = items.filter(v => name(v).toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru")) &&
      (!sign || (sign === "zero" ? value(v) === 0 : sign === "positive" ? value(v) > 0 : value(v) < 0)));
    if (order && order !== extraSort?.value) list.sort((a,b) => order === "name" ? name(a).localeCompare(name(b),"ru") :
      order === "asc" ? value(a)-value(b) : value(b)-value(a));
    return list;
  }
  const fields = <div className="flex min-w-0 flex-wrap gap-2">
      <input type="search" aria-label="Поиск по названию" placeholder="Найти по названию" value={query} onChange={e=>setQuery(e.target.value)} className={field}/>
      <select aria-label="Фильтр по стоимости" value={sign} onChange={e=>setSign(e.target.value)} className={field}>
        <option value="">Все суммы</option><option value="positive">Выше нуля</option><option value="zero">Нулевые</option><option value="negative">Ниже нуля</option></select>
      <select aria-label="Сортировка по активам" value={order} onChange={e=>setOrder(e.target.value)} className={field}>
        <option value="">Исходный порядок</option><option value="desc">Сначала крупные</option><option value="asc">Сначала мелкие</option><option value="name">По названию</option>
        {extraSort && <option value={extraSort.value}>{extraSort.label}</option>}</select>
    </div>;
  const controls = <details className="my-2 text-xs text-slate-400">
    <summary className="cursor-pointer py-1 text-cyan-300">Поиск и фильтры</summary>
    {fields}
  </details>;
  return { rows, controls, fields, order, filtered: Boolean(query.trim() || sign) };
}
