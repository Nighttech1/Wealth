import { useState } from "react";
import { useBudget } from "../../context/BudgetContext";
import { saveBudgetCategory, type BudgetCategory } from "../../services/budgetCatalog";

export function BudgetCategorySettings({onSaved}:{onSaved?:()=>void}) {
  const { catalog, catalogStatus, rows } = useBudget();
  const [flow, setFlow] = useState<BudgetCategory["flow"]>("expense");
  const [id, setId] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const localLabels = new Map(rows.map(row => [row.id, row.label]));
  const options = catalog.filter(item => item.flow === flow).map(item => ({
    ...item, title: localLabels.get(item.id) ?? item.title,
  }));
  let section = "";
  for (const row of rows) {
    if (row.kind === "section") section = row.id;
    if (row.kind === "line" && section === (flow === "expense" ? "expenses" : "income") &&
        !options.some(item => item.id === row.id)) options.push({ id: row.id, title: row.label, flow });
  }
  const control = "min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-slate-100";
  return <section aria-label="Категории операций и бюджета" className="glass-card mt-6 p-5 md:p-8">
    <h2 className="text-xl font-semibold">Категории операций и бюджета</h2>
    <p className="mt-1 text-sm text-slate-400">Название общее для истории операций и строки бюджета. При переименовании сохраняются суммы и операции прошлых месяцев.</p>
    <form className="mt-4 grid items-end gap-3 sm:grid-cols-2" onSubmit={async event => {
      event.preventDefault(); setBusy(true); setMessage("");
      try {
        const saved = await saveBudgetCategory(title.trim(), flow, id || undefined, catalog.some(c => c.id === id));
        setId(saved.id); setTitle(saved.title); setMessage("Сохранено"); onSaved?.();
      } catch (err) { setMessage(err instanceof Error ? err.message : "Ошибка сохранения"); }
      finally { setBusy(false); }
    }}>
      <label className="space-y-1 text-sm">Направление<select aria-label="Направление" className={control} value={flow} onChange={e => {
        setFlow(e.target.value as BudgetCategory["flow"]); setId(""); setTitle(""); setMessage("");
      }}><option value="expense">Расходы</option><option value="income">Доходы</option></select></label>
      <label className="space-y-1 text-sm">Категория<select aria-label="Категория" className={control} value={id} onChange={e => {
        setId(e.target.value); setTitle(options.find(c => c.id === e.target.value)?.title ?? ""); setMessage("");
      }}><option value="">Добавить новую категорию</option>{options.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label className="space-y-1 text-sm">Название категории<input required maxLength={100} className={control} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <button disabled={busy || !!catalogStatus || !title.trim()} className="min-h-11 rounded-lg bg-cyan-400 px-4 font-semibold text-slate-950 disabled:opacity-50">{id ? "Сохранить название" : "Добавить категорию"}</button>
    </form><p className="mt-2 text-sm text-cyan-200" role="status">{catalogStatus || message}</p>
  </section>;
}
