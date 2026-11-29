import { useEffect, useState } from "react";

import { motion, useReducedMotion } from "motion/react";
import { announceFinanceChange, watchFinanceChanges } from "../services/budgetCatalog";
import { HistoryFilters, HistoryPages, useHistoryQuery } from "./HistoryFilters";
import { counterpartyRole, smsAmount, smsBankNames, smsDate } from "../services/categoryMappingsApi";

type SmsItem = {
  id: string; bank: string; received_at: string; kopecks: number; line_id: string | null;
  parser_key?: string | null; counterparty?: string | null; counterparty_kind?: string | null; card_suffix?: string | null;
  category_locked?: boolean;
};

type Category = { id: string; title: string; flow: string };

export function TransactionsPage() {
  const reduced = useReducedMotion();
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
    let inFlight = false;
    async function load() {
      if (inFlight) return;
      inFlight = true;
      try {
        const res = await fetch("/api/v1/director/sms/recent" + history.suffix, { signal: abort.signal, cache: "no-store" });
        if (!res.ok) throw new Error(res.status === 401 ? "Откройте страницу входа Wealth." : "Не удалось получить операции.");
        const data = await res.json();
        if (!Array.isArray(data.items)) throw new Error("Сервер вернул неизвестный формат истории.");
        if (abort.signal.aborted) return;
        setError("");
        setHasMore(data.has_more);
        setItems(data.items);
        setCategories(data.categories);
      } catch (e) {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Ошибка связи с Wealth.");
      } finally {
        inFlight = false;
        if (!abort.signal.aborted) setBusy(false);
      }
    }
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 15000);
    return () => { clearInterval(timer); abort.abort(); };
  }, [version, history.suffix]);

  useEffect(() => watchFinanceChanges(() => setVersion(v => v + 1)), []);

  async function choose(id: string, line_id: string) {
    setSaving(id);
    setEditError("");
    try {
      const res = await fetch("/api/v1/director/sms/events/" + id + "/category", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({line_id: line_id || null})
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
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-6 text-slate-100">
      <h1 className="text-2xl font-semibold">История операций</h1>
      <a className="inline-block py-2 text-cyan-300 underline" href="/investments/tbank">Т-Инвестиции</a>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg">Банковские операции</h2>
        <button type="button" disabled={busy} onClick={() => setVersion(v => v + 1)}
          className="min-h-11 rounded-lg border border-slate-600 px-4 text-sm text-cyan-300">Обновить</button>
      </div>
      <p className="text-sm text-slate-300">Операции из банковских SMS. Время московское, суммы в рублях. Операции входят в факт бюджета за месяц операции. Переводы между своими счетами исключены.</p>
      <a href="/settings#category-rules" className="inline-block text-sm text-cyan-300 underline">Настроить правила категорий</a>
      {history.criteria.counterparty && <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-700 px-4 py-2 text-sm">
        <p>Источник · <strong>{history.criteria.counterparty}</strong></p>
        <a className="inline-flex min-h-11 items-center text-cyan-300 underline" href="/transactions">Все источники</a>
      </div>}
      <HistoryFilters apply={history.apply} searchHint="Магазин, отправитель, получатель, банк или сумма" filters={[
        {key:"bank",label:"Банк",choices:[{value:"vtb",label:"ВТБ"},{value:"tbank",label:"Т-Банк"}]},
        {key:"category",label:"Категория",choices:[{value:"uncategorized",label:"Без категории"}, ...categories.map(c => ({value:c.id,label:c.title}))]}
      ]} />
      {busy && <p role="status">Загрузка операций…</p>}
      {error && <p role="alert">{error} <a className="underline" href="/api/v1/session/login">Вход в Wealth</a></p>}
      {!busy && !error && items?.length === 0 && (history.filtered || history.offset > 0 ? <p>По этим условиям операций нет.</p> : <p>Операций пока нет. После следующего SMS от банка нажмите «Проверить доставку» в Wealth SMS, затем «Обновить» здесь.</p>)}
      {editError && <p role="alert">{editError}</p>}
      {!error && !busy && items && items.length > 0 && <div className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/75 shadow-lg">
        <table aria-label="Операции по SMS" className="w-full table-fixed text-left text-xs sm:text-sm">
          <thead className="bg-slate-800/70 text-slate-300"><tr>
            <th className="w-[38%] p-2 sm:p-4">Операция</th><th className="w-[35%] p-2">Статья бюджета</th><th className="p-2 text-right sm:p-4">Сумма</th>
          </tr></thead>
          <tbody>{items.map(item => <motion.tr key={item.id} data-event-id={item.id}
            initial={reduced ? false : {opacity:0, y:4}} animate={{opacity:1,y:0}} transition={{duration:0.18}}
            className="border-t border-slate-800 hover:bg-cyan-950/25 focus-within:bg-cyan-950/25">
            <td className="break-words p-2 sm:p-4">
              {item.counterparty && <>
                <span className="block text-xs text-slate-400">{counterpartyRole(item.counterparty_kind, item.kopecks > 0)}</span>
                <span className="block font-semibold">{item.counterparty}</span>
              </>}
              <span className="block">{smsBankNames[item.bank] ?? item.bank}{item.card_suffix && " · •• " + item.card_suffix}</span>
              <time className="text-slate-400" dateTime={item.received_at}>{smsDate.format(new Date(item.received_at))}</time></td>
            <td className="py-2 pr-1">
              <select aria-label="Статья бюджета" className="min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-1 text-cyan-200 sm:px-2" value={item.line_id ?? ""} disabled={saving !== null || busy} onChange={e => void choose(item.id, e.target.value)}>
                <option disabled={!item.category_locked} value="">{item.category_locked ? "Вернуть автоматический выбор" : categories.find(c => c.id === (item.kopecks > 0 ? "inc-unmapped" : "exp-unmapped"))?.title ?? "Без категории"}</option>
                {categories.filter(c => c.flow === "transfer" || c.flow === (item.kopecks > 0 ? "income" : "expense")).map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
              {item.parser_key && <small className="block text-slate-400">{item.parser_key}</small>}
            </td>
            <td className={"p-2 text-right font-semibold tabular-nums sm:p-4 "+(item.kopecks>0?"text-emerald-300":"text-slate-100")}>{smsAmount.format(item.kopecks / 100)}</td>
          </motion.tr>)}</tbody>
        </table>
      </div>}
      {!busy && !error && <HistoryPages offset={history.offset} hasMore={hasMore} go={history.setOffset} />}
      <a className="inline-block py-2 text-cyan-300 underline" href="/api/v1/director#sms">Подключение телефона и загрузка Wealth SMS</a>
    </main>
  );
}
