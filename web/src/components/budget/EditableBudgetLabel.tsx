import { useEffect, useRef, useState } from "react";
import type { BudgetTableRow } from "../../data/budget2025";

interface EditableBudgetLabelProps {
  row: BudgetTableRow;
  className?: string;
  onRename: (rowId: string, label: string) => void | Promise<void>;
}

export function EditableBudgetLabel({ row, className, onRename }: EditableBudgetLabelProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(row.label);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);

  useEffect(() => {
    if (editing) { input.current?.focus(); input.current?.select(); }
  }, [editing]);

  function start() {
    setDraft(row.label);
    setError("");
    setEditing(true);
  }

  async function commit() {
    if (submitting.current) return;
    const label = draft.trim();
    if (!label || label === row.label) { setEditing(false); return; }
    submitting.current = true;
    try {
      await onRename(row.id, label);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить название");
    } finally { submitting.current = false; }
  }

  if (editing) return <span className="inline-grid gap-1">
    <input ref={input} data-no-drag-scroll value={draft} maxLength={100}
      onChange={e => { setDraft(e.target.value); setError(""); }}
      onBlur={() => { void commit(); }}
      onKeyDown={e => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setEditing(false);
      }}
      className="min-w-[8rem] max-w-[14rem] rounded border border-cyan-500/50 bg-slate-900 px-1.5 py-0.5 text-sm text-slate-100 focus:outline-cyan-400"
      aria-label="Название статьи" />
    {error && <small role="alert" className="text-rose-300">{error}</small>}
  </span>;

  return <button type="button" className={className + " text-left"} onDoubleClick={start}
    onClick={e => { if (e.detail === 0) start(); }}
    title="Двойной клик — переименовать">{row.label}</button>;
}
