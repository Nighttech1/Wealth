import { useEffect, useState } from "react";

import { announceFinanceChange, watchFinanceChanges } from "../services/budgetCatalog";
import { HistoryFilters, HistoryPages, useHistoryQuery } from "./HistoryFilters";

type SmsItem = { id: string; bank: string; received_at: string; kopecks: number; line_id: string | null };

type Category = { id: string; title: string; flow: string };

const money = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", signDisplay: "always" });
const date = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });

export function TransactionsPage() {
  const history = useHistoryQuery();
  const [hasMore, setHasMore] = useState(false);
  const [items, setItems] = useState<SmsItem[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [editError, setEditError] = useState("");
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    const abort = new AbortController();
    setBusy(true);
    setError("");
    async function load() {
      try {
        const res = await fetch("/api/v1/director/sms/recent" + history.suffix, { signal: abort.signal, cache: "no-store" });
        if (!res.ok) throw new Error(res.status === 401 ? "Откройте страницу входа Wealth." : "Не удалось получить операции.");
        const data = await res.json();
        if (!Array.isArray(data.items)) throw new Error("Сервер вернул неизвестный формат истории.");
        if (abort.signal.aborted) return;
        setHasMore(data.has_more);
        setItems(data.items);
        setCategories(data.categories);
      } catch (e) {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Ошибка связи с Wealth.");
      } finally {
        if (!abort.signal.aborted) setBusy(false);
      }
    }
    void load();
    return () => abort.abort();
  }, [version, history.suffix]);

  useEffect(() => watchFinanceChanges(() => setVersion(v => v + 1)), []);

  async function choose(id: string, line_id: string) {
    setSaving(id);
    setEditError("");
    try {
      const res = await fetch("/api/v1/director/sms/events/" + id + "/category", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({line_id})
      });
      if (!res.ok) throw new Error();
      announceFinanceChange();
    } catch {
      setEditError("Не удалось сохранить статью бюджета. Повторите выбор.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6 text-slate-100">
      <h1 className="text-2xl font-semibold">История операций</h1>
      <a className="inline-block py-2 text-cyan-300 underline" href="/investments/tbank">Т-Инвестиции</a>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg">Предварительные операции</h2>
        <button type="button" disabled={busy} onClick={() => setVersion(v => v + 1)}
          className="min-h-11 rounded-lg border border-slate-600 px-4 text-sm text-cyan-300">Обновить</button>
      </div>
      <p className="text-sm text-slate-300">Операции из банковских SMS. Время московское. Суммы входят в факт бюджета за месяц операции. Переводы между своими счетами исключены.</p>
      <HistoryFilters apply={history.apply} searchHint="Банк, статья бюджета или сумма" filters={[
        {key:"bank",label:"Банк",choices:[{value:"vtb",label:"ВТБ"},{value:"tbank",label:"Т-Банк"}]},
        {key:"category",label:"Категория",choices:[{value:"uncategorized",label:"Без категории"}, ...categories.map(c => ({value:c.id,label:c.title}))]}
      ]} />
      {busy && <p role="status">Загрузка операций…</p>}
      {error && <p role="alert">{error} <a className="underline" href="/api/v1/session/login">Вход в Wealth</a></p>}
      {!busy && !error && items?.length === 0 && (history.filtered || history.offset > 0 ? <p>По этим условиям операций нет.</p> : <p>Операций пока нет. После следующего SMS от банка нажмите «Проверить доставку» в Wealth SMS, затем «Обновить» здесь.</p>)}
      {editError && <p role="alert">{editError}</p>}
      {!error && !busy && items && items.length > 0 && <ul className="divide-y divide-slate-800" aria-label="Операции по SMS">
        {items.map(item => <li key={item.id} className="flex items-center justify-between gap-3 py-3">
          <div><p>{item.bank === "vtb" ? "ВТБ" : "Т-Банк"}</p>
          <time className="text-sm text-slate-400" dateTime={item.received_at}>{date.format(new Date(item.received_at))}</time>
          <label className="mt-2 block text-xs text-slate-400">Статья бюджета<br />
            <select aria-label="Статья бюджета" className="mt-1 min-h-11 max-w-full cursor-pointer rounded-xl border border-cyan-900 bg-slate-950 px-3 text-sm font-medium text-cyan-200 focus:ring-2 focus:ring-cyan-400" value={item.line_id ?? ""} disabled={saving !== null || busy} onChange={e => void choose(item.id, e.target.value)}>
              <option disabled value="">Без категории</option>
              {categories.filter(c => c.flow === "transfer" || c.flow === (item.kopecks > 0 ? "income" : "expense")).map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label></div>
          <strong className={item.kopecks > 0 ? "text-emerald-300" : "text-slate-100"}>{money.format(item.kopecks / 100)}</strong>
        </li>)}
      </ul>}
      {!busy && !error && <HistoryPages offset={history.offset} hasMore={hasMore} go={history.setOffset} />}
      <a className="inline-block py-2 text-cyan-300 underline" href="/api/v1/director#sms">Подключение телефона и загрузка Wealth SMS</a>
    </main>
  );
}
