import { useEffect, useRef, useState } from "react";
import type { BudgetTableRow } from "../../data/budget2025";

interface EditableBudgetLabelProps {
  row: BudgetTableRow;
  className?: string;
  onRename: (rowId: string, label: string) => void;
}

/** Двойной клик — переименование статьи (название обновляется везде, где читается row.label) */
export function EditableBudgetLabel({ row, className, onRename }: EditableBudgetLabelProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(row.label);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(row.label);
  }, [row.label]);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (!trimmed || trimmed === row.label) {
      setDraft(row.label);
      return;
    }
    try {
      onRename(row.id, trimmed);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Не удалось переименовать");
      setDraft(row.label);
    }
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        data-no-drag-scroll
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setDraft(row.label);
            setEditing(false);
          }
        }}
        className="min-w-[8rem] max-w-[14rem] rounded border border-cyan-500/50 bg-slate-900 px-1.5 py-0.5 text-sm text-slate-100 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
        aria-label="Название статьи"
      />
    );
  }

  return (
    <span
      data-no-drag-scroll
      className={className}
      onDoubleClick={() => setEditing(true)}
      title="Двойной клик — переименовать"
    >
      {row.label}
    </span>
  );
}
