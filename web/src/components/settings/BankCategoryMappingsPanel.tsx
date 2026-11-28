import { BudgetCategorySettings } from "./BudgetCategorySettings";
import { announceFinanceChange } from "../../services/budgetCatalog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Building2, RefreshCw } from "lucide-react";
import {
  categoryMappingsApi,
  SUPPORTED_BANKS,
  type BankCategoryMappingsDto,
  type BudgetCategoryOption,
} from "../../services/categoryMappingsApi";

function groupBudgetCategories(categories: BudgetCategoryOption[]) {
  const income = categories.filter((c) => c.flow === "income");
  const expense = categories.filter((c) => c.flow === "expense");
  return { income, expense };
}

export function BankCategoryMappingsPanel() {
  const [bank, setBank] = useState("vtb");
  const [data, setData] = useState<BankCategoryMappingsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drafts,setDrafts] = useState<Record<string,string>>({});
  const [saving,setSaving] = useState(false);
  const [status,setStatus] = useState("");
  const [adding,setAdding] = useState(false);
  const [raw,setRaw] = useState("");
  const [target,setTarget] = useState("");
  const dirty = Object.keys(drafts).length > 0 || adding;

  const currentRequest = useRef(0);
  const load = useCallback(async () => {
    const request = ++currentRequest.current;
    setLoading(true);
    setError(null);
    try {
      const dto = await categoryMappingsApi.list(bank);
      if (request === currentRequest.current) setData(dto);
    } catch (e) {
      if (request === currentRequest.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (request === currentRequest.current) setLoading(false);
    }
  }, [bank]);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(
    () => (data ? groupBudgetCategories(data.budget_categories) : null),
    [data]
  );

  async function save() {
    if (saving || !dirty || data?.bank_key!==bank) return;
    setSaving(true);
    setStatus("");
    try {
      const changes = Object.fromEntries(data.mappings
        .filter(item => item.id in drafts)
        .map(item => [item.raw_bank_category, drafts[item.id] || null]));
      if (adding) {
        const label = raw.trim().replace(/^SMS · /,"").trim();
        if (!label || !target) throw Error("Заполни оба столбца нового правила.");
        const key = "SMS · " + label;
        if (data.mappings.some(item=>item.raw_bank_category === key)) throw Error("Такая категория уже есть в таблице.");
        changes[key] = target;
      }
      await categoryMappingsApi.save(bank, changes);
      setAdding(false); setRaw(""); setTarget("");
      setDrafts({});
      announceFinanceChange();
      setStatus("Правила сохранены");
    } catch (e) {
      setStatus("Не удалось сохранить правила. "+(e instanceof Error ? e.message : String(e)));
    } finally {
      await load();
      setSaving(false);
    }
  }

  return (
    <section id="category-rules" className="glass-card mt-6 p-6 shadow-glow-sm md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-cyan-400" aria-hidden />
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Категории
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Выбери строку бюджета для категории из SMS или выписки. Правило автоматически разносит следующие SMS и пересчитывает уже полученные операции с этой категорией. Индивидуальные исправления сохраняются.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={saving || dirty} onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-400 hover:text-cyan-300"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Обновить
        </button>
      </div>

      <label className="mt-6 block max-w-xs">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-500">Банк</span>
        <select
          disabled={saving || dirty}
          value={bank}
          onChange={(e) => {setStatus(""); setBank(e.target.value);}}
          className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-sm text-slate-200 focus:border-cyan-500/50 focus:outline-none"
        >
          {Object.entries(SUPPORTED_BANKS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>

      {loading && <p className="mt-6 text-sm text-slate-500">Загрузка…</p>}
      {error && (
        <p className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {!loading && !error && data && grouped && (
        <table aria-label="Сопоставление категорий" className="mt-6 w-full table-fixed border-collapse text-left text-sm">
          <thead className="text-slate-400"><tr>
            <th scope="col" className="w-2/5 py-3 pr-2 font-medium">Категория из SMS</th>
            <th scope="col" className="py-3 font-medium">Категория в Wealth</th>
          </tr></thead>
          <tbody>
          {data.mappings.length === 0 && <tr><td colSpan={2} className="border-t border-slate-800 py-4 text-slate-400">
            Категории появятся после импорта операций из {data.bank_label}.
          </td></tr>}
          {data.mappings.map((item) => (
            <tr key={item.id} className="border-t border-slate-800">
              <th scope="row" className="break-words py-2 pr-2 font-normal">{item.raw_bank_category.replace(/^SMS · /,"")}</th>
              <td className="py-2">
              <select
                aria-label={"Статья для "+item.raw_bank_category}
                value={drafts[item.id] ?? item.internal_budget_line_id ?? ""}
                disabled={saving}
                onChange={e=>{
                  const value=e.target.value;
                  setStatus("");
                  setDrafts(current=>{
                    const next={...current};
                    if (value===(item.internal_budget_line_id??"")) delete next[item.id];
                    else next[item.id]=value;
                    return next;
                  });
                }}
                className="w-full rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-sm text-slate-200 focus:border-cyan-500/50 focus:outline-none disabled:opacity-60"
              >
                <option value="">— Неразмеченное —</option>
                {item.source_flow !== "expense" && <optgroup label="Доходы">
                  {grouped.income.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </optgroup>}
                {item.source_flow !== "income" && <optgroup label="Расходы">
                  {grouped.expense.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </optgroup>}
              </select>
              </td>
            </tr>
          ))}
          {adding && <tr className="border-t border-slate-800">
            <td className="py-2 pr-2"><input aria-label="Новая категория из SMS" maxLength={100} value={raw}
              onChange={e=>setRaw(e.target.value)} disabled={saving} placeholder="Например, Такси"
              className="min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-2" /></td>
            <td><select aria-label="Категория Wealth для нового правила" value={target}
              disabled={saving} onChange={e=>setTarget(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-2">
              <option value="">Выбери категорию</option>
              {(["expense","income"] as const).map(flow=><optgroup key={flow} label={flow==="expense" ? "Расходы" : "Доходы"}>
                {grouped[flow].map(c=><option key={c.id} value={c.id}>{c.title}</option>)}
              </optgroup>)}
            </select></td>
          </tr>}
          </tbody>
        </table>
      )}
      {data?.bank_key===bank && !error && <button type="button" disabled={saving}
        onClick={()=>{setAdding(!adding);setRaw("");setTarget("");setStatus("");}}
        className="mt-3 min-h-11 text-sm text-cyan-300">{adding ? "Отменить новое правило" : "Добавить правило"}</button>}
      <div className="mt-5 flex items-center justify-end gap-3 border-t border-slate-700 pt-4">
        <span role="status" className="text-sm text-slate-300">{status || (dirty ? "Есть изменения" : "")}</span>
        <button type="button" disabled={!dirty || loading || saving} onClick={()=>void save()}
          className="rounded-lg bg-cyan-300 px-4 py-2 font-semibold text-slate-950 disabled:opacity-40">
          {saving ? "Сохранение…" : "Сохранить"}
        </button>
      </div>
      <BudgetCategorySettings onSaved={()=>void load()} />
    </section>
  );
}
