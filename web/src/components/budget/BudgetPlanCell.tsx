import { useEffect, useRef, useState } from "react";
import { planRecord, savePlanCell } from "../../services/directorValues";

function parseRubles(text: string) {
  const clean = text.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!clean) return null;
  if (!/^\d{1,12}(\.\d{0,2})?$/.test(clean)) throw Error("Введи сумму в рублях, до двух знаков после запятой.");
  return Number(clean);
}

function confirmedAmount(target: string, month: string) {
  const record = planRecord(target, month);
  return record?.cleared ? null : record?.amount ?? null;
}

interface PlanCellProps {
  target: string;
  month: string;
  label: string;
  value: number | null;
  formatted: string;
}

export function BudgetPlanCell({target, month, label, value, formatted}: PlanCellProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const session = useRef({draft:"", previous:null as number | null, saved:null as number | null,
    dirty:false, focused:false, busy:false, needsRetry:false, timer:undefined as ReturnType<typeof setTimeout> | undefined});

  async function flush() {
    const state = session.current;
    clearTimeout(state.timer);
    if (state.busy || state.needsRetry || !state.dirty) return;
    let amount: number | null;
    try { amount = parseRubles(state.draft); }
    catch (reason) { setError((reason as Error).message); return; }
    if (amount === state.saved) {
      state.dirty = false;
      if (!state.focused) setEditing(false);
      return;
    }
    state.busy = true;
    const sent = state.draft;
    try {
      await savePlanCell(target, month, amount, state.previous);
      state.saved = state.previous = amount;
      state.dirty = sent !== state.draft;
      setError("");
      if (!state.dirty && !state.focused) setEditing(false);
    } catch (reason) {
      state.previous = confirmedAmount(target, month);
      state.needsRetry = true;
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить план.");
      return;
    } finally {
      state.busy = false;
    }
    if (state.dirty) void flush();
  }

  // Route changes and page reloads must flush a valid draft even before the debounce.
  useEffect(() => {
    if (!editing) return;
    const saveOnExit = () => { void flush(); };
    window.addEventListener("pagehide", saveOnExit);
    return () => {
      window.removeEventListener("pagehide", saveOnExit);
      saveOnExit();
    };
  }, [editing, target, month]);

  if (!editing) return (
    <button type="button" aria-label={label} className="w-full min-h-7 rounded text-center hover:bg-cyan-400/10 focus-visible:outline-cyan-400"
      onClick={() => {
        const draft = value == null ? "" : String(value).replace(".", ",");
        Object.assign(session.current, {draft, previous:confirmedAmount(target, month), saved:value, dirty:false, focused:true, needsRetry:false});
        setText(draft); setError(""); setEditing(true);
      }}>{formatted}</button>
  );

  return <>
    <input autoFocus inputMode="decimal" aria-label={label} aria-invalid={!!error}
      className="w-full min-w-0 rounded border border-cyan-500/60 bg-slate-950 px-1 py-1 text-center text-base text-cyan-100 outline-cyan-400 lg:text-sm"
      value={text}
      onFocus={e => { session.current.focused = true; e.currentTarget.select(); }}
      onChange={e => {
        const state = session.current;
        state.draft = e.target.value; state.dirty = true; state.needsRetry = false;
        setText(state.draft); setError("");
        clearTimeout(state.timer);
        state.timer = setTimeout(() => void flush(), 400);
      }}
      onBlur={() => {
        session.current.focused = false;
        if (session.current.dirty || session.current.busy) void flush();
        else setEditing(false);
      }}
      onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
    {error && <div role="alert" className="whitespace-normal text-xs text-rose-300">{error}{" "}
      <button type="button" className="underline" onClick={() => { session.current.needsRetry = false; void flush(); }}>Повторить</button>
    </div>}
  </>;
}
