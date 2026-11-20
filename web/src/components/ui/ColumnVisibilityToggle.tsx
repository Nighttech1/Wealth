import { Columns3 } from "lucide-react";
import { useState } from "react";

export interface ColumnToggleOption {
  id: string;
  label: string;
  locked?: boolean;
}

interface ColumnVisibilityToggleProps {
  options: ColumnToggleOption[];
  visible: Record<string, boolean>;
  onChange: (id: string, visible: boolean) => void;
  onReset?: () => void;
}

export function ColumnVisibilityToggle({
  options,
  visible,
  onChange,
  onReset,
}: ColumnVisibilityToggleProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-1 text-xs text-slate-400 hover:text-cyan-300"
        aria-expanded={open}
      >
        <Columns3 className="h-3.5 w-3.5" />
        Столбцы
      </button>
      {open && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40"
            aria-label="Закрыть"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 z-50 mt-1 min-w-[200px] rounded-xl border border-slate-800 bg-slate-950 p-3 shadow-glow-sm">
            <p className="mb-2 text-[10px] uppercase tracking-wider text-slate-500">Видимость</p>
            <ul className="space-y-1.5">
              {options.map((opt) => (
                <li key={opt.id}>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={visible[opt.id] ?? true}
                      disabled={opt.locked}
                      onChange={(e) => onChange(opt.id, e.target.checked)}
                      className="rounded border-slate-600"
                    />
                    {opt.label}
                  </label>
                </li>
              ))}
            </ul>
            {onReset && (
              <button
                type="button"
                onClick={() => {
                  onReset();
                  setOpen(false);
                }}
                className="mt-2 w-full text-left text-[10px] text-cyan-500 hover:text-cyan-300"
              >
                Сбросить
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
