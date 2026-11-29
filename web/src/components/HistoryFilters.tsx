import { useState } from "react";

export type Choice = { value: string; label: string };
type Filter = { key: string; label: string; choices: Choice[] };
type Criteria = Record<string, string>;

function initialCriteria():Criteria {
  const result:Criteria={};
  const params=new URLSearchParams(window.location.search);
  for(const key of ["since","until","category","direction","q","bank","counterparty","counterparty_kind"]) {
    const value=params.get(key);
    if(value) result[key]=value;
  }
  return result;
}

export function useHistoryQuery() {
  const [criteria, setCriteria] = useState<Criteria>(initialCriteria);
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams(Object.entries(criteria).filter(([, value]) => value !== ""));
  const filtered = Object.entries(criteria).some(([key, value]) => key !== "sort" && Boolean(value));
  if (offset) params.set("offset", String(offset));
  const encoded = params.toString();
  function apply(next: Criteria) {
    setOffset(0);
    setCriteria(next);
  }
  return { criteria, suffix: encoded ? "?" + encoded : "", filtered, offset, setOffset, apply };
}

const fieldClass = "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-3 text-base text-white";
const button = "min-h-11 rounded-lg border border-slate-600 px-4 text-sm text-cyan-300";
const directions = [{value:"in", label:"Поступления"}, {value:"out", label:"Списания"}];
const sorts = [
  {value:"oldest", label:"Сначала старые"}, {value:"amount_desc", label:"Сумма по убыванию"},
  {value:"amount_asc", label:"Сумма по возрастанию"}
];

export function HistoryFilters({ filters, searchHint, apply, multipleCurrencies = false }: {
  filters: Filter[]; searchHint: string; apply: (next: Criteria) => void; multipleCurrencies?: boolean;
}) {
  const [draft, setDraft] = useState<Criteria>(initialCriteria);
  const change = (key: string, value: string) => setDraft(prev => ({ ...prev, [key]: value }));
  return <form role="search" aria-label="Поиск и фильтры" className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
    onSubmit={event => { event.preventDefault(); apply({...draft, q: (draft.q ?? "").trim()}); }}>
    <label className="block text-sm text-slate-300">Поиск
      <input className={fieldClass} type="search" placeholder={searchHint} maxLength={160} value={draft.q ?? ""} onChange={e => change("q", e.target.value)} />
    </label>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {[["since","Дата с"],["until","Дата по"]].map(([key,title]) => <label key={key} className="min-w-0 text-sm text-slate-300">{title}
        <input type="date" className={fieldClass} min={key === "until" ? draft.since : undefined} max={key === "since" ? draft.until : undefined}
          value={draft[key] ?? ""} onChange={e => change(key,e.target.value)} /></label>)}
      {[...filters, {key:"direction", label:"Направление", choices:directions}, {key:"sort", label:"Сортировка", choices:sorts}].map(field =>
        <label key={field.key} className="min-w-0 text-sm text-slate-300">{field.label}
          <select aria-label={field.label} className={fieldClass} value={draft[field.key] ?? ""} onChange={e => change(field.key,e.target.value)}>
            <option value="">{field.key === "sort" ? "Сначала новые" : "Все"}</option>
            {field.choices.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>)}
    </div>
    {multipleCurrencies && draft.sort?.startsWith("amount") && <p className="text-sm text-slate-400">Суммы сортируются внутри каждой валюты.</p>}
    <div className="flex flex-wrap gap-2">
      <button className={button} type="submit">Применить</button>
      <button className={button} type="button" onClick={() => { setDraft({}); apply({}); }}>Сбросить</button>
    </div>
  </form>;
}

export function HistoryPages({offset, hasMore, go}: {offset: number; hasMore: boolean; go: (offset: number) => void}) {
  if (!offset && !hasMore) return null;
  return <nav aria-label="Страницы истории" className="flex items-center gap-3">
    {offset > 0 && <button className={button} onClick={() => go(Math.max(0,offset-50))}>Назад</button>}
    <span>Страница {Math.floor(offset/50)+1}</span>
    {hasMore && <button className={button} onClick={() => go(offset+50)}>Далее</button>}
  </nav>;
}
