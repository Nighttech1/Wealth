import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useBudget } from "../../context/BudgetContext";
import { announceFinanceChange, budgetChoices, saveBudgetCategory } from "../../services/budgetCatalog";
import {
  counterpartyRole, loadSmsSources, saveSourceChanges, smsAmount, smsBankNames, smsDate, sourceKey,
  type SmsSource, type SourceChange,
} from "../../services/categoryMappingsApi";
import { BudgetCategorySettings } from "./BudgetCategorySettings";
import { HistoryPages } from "../HistoryFilters";

const control = "min-h-11 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-2 text-sm text-slate-100 focus:border-cyan-400";
const button = "min-h-11 rounded-lg border border-slate-700 px-3 text-sm text-cyan-300 disabled:opacity-50";

function savedChoice(item: SmsSource) {
  if (item.type === "operation" && !item.category_locked) return "";
  return item.line_id ?? "";
}

function operationsHref(item: Extract<SmsSource,{type:"counterparty"}>) {
  const params = new URLSearchParams({
    counterparty: item.counterparty, counterparty_kind: item.counterparty_kind,
    bank: item.bank, direction: item.direction === "incoming" ? "in" : "out",
  });
  return "/transactions?" + params;
}

export function BankCategoryMappingsPanel() {
  const { catalog, catalogStatus, rows } = useBudget();
  const choices = budgetChoices(rows, catalog);
  const [bank, setBank] = useState("");
  const [direction, setDirection] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<{items: SmsSource[]; has_more:boolean} | null>(null);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string,SourceChange>>({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const count = Object.keys(drafts).length;

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({offset: String(offset), limit: "50"});
    if (bank) params.set("bank", bank);
    if (direction) params.set("direction", direction);
    if (query) params.set("q", query);
    setPage(null);
    setError("");
    loadSmsSources(params, controller.signal).then(data => {
      if (!controller.signal.aborted) setPage(data);
    }).catch(err => {
      if (!controller.signal.aborted) setError(err instanceof TypeError ? "Нет связи с Wealth. Попробуй обновить список." : err.message);
    });
    return () => controller.abort();
  }, [bank, direction, query, offset, revision]);

  function choose(item: SmsSource, lineId: string) {
    if (count >= 500 && !(sourceKey(item) in drafts)) {
      setStatus("Сохрани первые 500 изменений. Затем можно продолжить разметку.");
      return;
    }
    setStatus("");
    setDrafts(current => {
      const next = {...current};
      const key = sourceKey(item);
      if (lineId === savedChoice(item)) delete next[key];
      else if (item.type === "operation") next[key] = {type: item.type, id: item.id, line_id: lineId || null};
      else next[key] = {
        type: item.type, bank: item.bank, direction: item.direction,
        counterparty_kind: item.counterparty_kind, counterparty: item.counterparty, line_id: lineId || null,
      };
      return next;
    });
  }

  async function save() {
    if (!count || saving) return;
    setSaving(true);
    setStatus("");
    try {
      const selected = new Set(Object.values(drafts).map(change=>change.line_id).filter(id=>id && id !== "own-transfer"));
      for (const id of selected) {
        const choice = choices.find(c=>c.id === id);
        if (!choice) throw Error("Категория удалена из бюджета. Выбери другую статью.");
        if (!catalog.some(c=>c.id === id)) await saveBudgetCategory(choice.title, choice.flow, choice.id);
      }
      await saveSourceChanges(Object.values(drafts));
      setDrafts({});
      setStatus("Изменения сохранены");
      announceFinanceChange();
      setRevision(r => r + 1);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Не удалось сохранить изменения. Попробуй ещё раз.");
    } finally {
      setSaving(false);
    }
  }

  return <section id="category-rules" className="glass-card mt-6 p-4 shadow-glow-sm sm:p-6 md:p-8">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">Категории</h2>
      <button type="button" disabled={saving} onClick={() => setRevision(r => r + 1)} className={button}>
        <RefreshCw aria-hidden className="mr-2 inline h-4 w-4"/>Обновить
      </button>
    </div>
    <p className="mt-2 max-w-3xl text-sm text-slate-400">Выбери статью бюджета для магазина, отправителя или получателя. После сохранения правило действует на прошлые и новые SMS этого банка в том же направлении. Статьи, выбранные для отдельных операций вручную, сохраняются.</p>
    <form role="search" aria-label="Фильтры источников" className="mt-5 grid grid-cols-2 items-end gap-3 lg:grid-cols-[minmax(12rem,2fr)_1fr_1fr_auto]" onSubmit={event => {
      event.preventDefault(); setQuery(search.trim()); setOffset(0);
    }}>
      <label className="col-span-2 grid gap-1 text-sm text-slate-300 lg:col-span-1">Поиск по источникам
        <input type="search" aria-label="Поиск источников" placeholder="Имя, название, карта или сумма" maxLength={160}
          value={search} onChange={e => setSearch(e.target.value)} className={control}/>
      </label>
      <label className="grid gap-1 text-sm text-slate-300">Банк
        <select aria-label="Банк источника" className={control} value={bank} onChange={e => {setBank(e.target.value); setOffset(0);}}>
          <option value="">Все банки</option>{Object.entries(smsBankNames).map(([key,title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm text-slate-300">Направление
        <select aria-label="Направление операции" className={control} value={direction} onChange={e => {setDirection(e.target.value); setOffset(0);}}>
          <option value="">Все операции</option><option value="incoming">Поступления</option><option value="outgoing">Списания</option>
        </select>
      </label>
      <button type="submit" className={button}>Найти</button>
    </form>
    {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
    {!page && !error && <p role="status" className="mt-4 text-sm text-slate-400">Загрузка источников…</p>}
    {page && <div className="mt-5">
      {page.items.length === 0 ? <p className="text-sm text-slate-400">
        {query || bank || direction || offset ? "По этим условиям операций нет." : "Источники появятся после получения банковских SMS."}
      </p> : <>
        <p className="mb-2 text-xs text-slate-400">Последняя операция по каждому источнику. Суммы в рублях, время московское.</p>
        <table aria-label="Источники операций" className="w-full table-fixed border-collapse text-left text-sm">
          <thead className="text-slate-400"><tr><th scope="col" className="w-[53%] py-2 pr-2 font-medium">Источник операции</th><th scope="col" className="py-2 font-medium">Статья бюджета</th></tr></thead>
          <tbody>{page.items.map(item => {
            const incoming = item.direction === "incoming";
            const name = item.type === "counterparty" ? item.counterparty : "Без имени";
            const key = sourceKey(item);
            const when = smsDate.format(new Date(item.received_at));
            const amount = smsAmount.format(item.kopecks/100);
            const bankName = smsBankNames[item.bank] ?? item.bank;
            const flow = incoming ? "income" : "expense";
            const automaticTitle = item.line_id === "own-transfer" ? "Между своими счетами" : choices.find(c => c.id === item.line_id)?.title;
            return <tr key={key} data-source-type={item.type} data-operation-id={item.type === "operation" ? item.id : undefined} data-direction={item.direction} className="border-t border-slate-800 align-middle">
              <th scope="row" className="break-words py-3 pr-2 font-normal">
                <span className="block text-xs text-slate-400">{incoming ? "Поступление" : "Списание"}{item.type === "counterparty" && " · " + counterpartyRole(item.counterparty_kind, incoming)}</span>
                <span className="mt-0.5 block font-semibold text-slate-100">{name}</span>
                <span className="mt-0.5 block text-xs text-slate-400">{bankName}{item.card_suffix && " · •• " + item.card_suffix}</span>
                <span className="block text-xs text-slate-300"><time dateTime={item.received_at}>{when}</time> · {amount}</span>
                {item.type === "counterparty" && <a href={operationsHref(item)} className="inline-flex min-h-9 items-center text-xs text-cyan-300 underline">Найти операции ({item.count})</a>}
              </th>
              <td className="py-3">
                <select aria-label={"Статья для " + name + ", " + (incoming ? "поступление" : "списание") + ", " + bankName + ", " + when + ", " + amount}
                  disabled={saving || !!catalogStatus || (count >= 500 && !(key in drafts))} value={key in drafts ? drafts[key]!.line_id ?? "" : savedChoice(item)}
                  className={control} onChange={e => choose(item, e.target.value)}>
                  <option value="">{item.type === "counterparty" ? "Без правила" : item.category_locked ? "Вернуть автоматический выбор" : automaticTitle ? "Автоматически · " + automaticTitle : "Без категории"}</option>
                  {choices.filter(c => c.flow === flow).map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                  <option value="own-transfer">Между своими счетами</option>
                </select>
              </td>
            </tr>;
          })}</tbody>
        </table>
      </>}
      {page.items.some(item => item.type === "operation") && <p className="mt-3 text-sm text-slate-400">
        Для строки «Без имени» выбор действует только на эту операцию. Чтобы дополнить старые записи, установи и запусти <a href="#wealth-sms" className="text-cyan-300 underline">обновлённый Wealth SMS</a> на телефоне. Приложение сможет найти имя, если оно есть в сохранившемся SMS.
      </p>}
      <div className="mt-3"><HistoryPages offset={offset} hasMore={page.has_more} go={setOffset}/></div>
    </div>}
    {catalogStatus && <p role="status" className="mt-3 text-sm text-slate-400">{catalogStatus}</p>}
    <div className={"mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-slate-700 py-3" +
      (count ? " sticky bottom-0 z-10 bg-slate-950 px-2" : "")}>
      <span role="status" className="text-sm text-slate-300">{status || (count === 500 ? "Сохрани эти 500 изменений, чтобы продолжить." : count ? "Изменено строк: " + count : "")}</span>
      {count > 0 && <button type="button" disabled={saving} className={button} onClick={() => {setDrafts({}); setStatus("");}}>Отменить изменения</button>}
      <button type="button" disabled={!count || saving} onClick={() => void save()}
        className="min-h-11 rounded-lg bg-cyan-300 px-4 font-semibold text-slate-950 disabled:opacity-40">
        {saving ? "Сохранение…" : "Сохранить"}
      </button>
    </div>
    <BudgetCategorySettings/>
  </section>;
}
