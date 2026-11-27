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
  const dirty=Object.keys(drafts).length>0;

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
      for (const item of data.mappings) {
        if (!(item.id in drafts)) continue;
        const lineId=drafts[item.id] || null;
        await categoryMappingsApi.save({bank_key:bank, raw_bank_category:item.raw_bank_category, internal_budget_line_id:lineId});
        setDrafts(current=>{const next={...current}; delete next[item.id]; return next;});
      }
      setStatus("Правила сохранены");
    } catch (e) {
      setStatus("Не удалось сохранить все правила. "+(e instanceof Error ? e.message : String(e)));
    } finally {
      announceFinanceChange();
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
              Сопоставление категорий банков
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

      {!loading && !error && data && data.mappings.length === 0 && (
        <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/40 px-4 py-4 text-sm text-slate-500">
          <p>Пока нет категорий от {data.bank_label}.</p>
          <p>Категории появятся после импорта операций.</p>
        </div>
      )}

      {!loading && !error && data && data.mappings.length > 0 && grouped && (
        <ul className="mt-6 space-y-3">
          {data.mappings.map((item) => (
            <li
              key={item.id}
              className="grid gap-3 rounded-xl border border-slate-800/80 bg-white/5 p-4 md:grid-cols-2 md:items-center"
            >
              <div>
                <p className="font-medium text-slate-100">{item.raw_bank_category}</p>
                {item.internal_budget_line_title && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    Сейчас: {item.internal_budget_line_title}
                    {item.internal_budget_flow === "income" ? " (доход)" : " (расход)"}
                  </p>
                )}
              </div>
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
                <optgroup label="Доходы">
                  {grouped.income.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Расходы">
                  {grouped.expense.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </optgroup>
              </select>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 flex items-center justify-end gap-3 border-t border-slate-700 pt-4">
        <span role="status" className="text-sm text-slate-300">{status || (dirty ? "Есть изменения" : "")}</span>
        <button type="button" disabled={!dirty || loading || saving} onClick={()=>void save()}
          className="rounded-lg bg-cyan-300 px-4 py-2 font-semibold text-slate-950 disabled:opacity-40">
          {saving ? "Сохранение…" : "Сохранить"}
        </button>
      </div>
    </section>
  );
}
