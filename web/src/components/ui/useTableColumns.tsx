import { useRef, useState } from "react";

const clamp = (width: number) => Math.min(1000, Math.max(60, width));

export function useTableColumns(storageKey: string, defaultWidth: (key: string) => number) {
  const [widths, setWidths] = useState<Record<string, number>>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
      return Object.fromEntries(Object.entries(stored).filter((pair): pair is [string,number] => typeof pair[1] === "number" && Number.isFinite(pair[1])));
    } catch { return {}; }
  });
  const drag = useRef<{key:string; x:number; width:number} | null>(null);
  function width(key:string) { return clamp(widths[key] ?? defaultWidth(key)); }
  function resize(key:string, value:number, persist:boolean) {
    const next = {...widths, [key]:clamp(value)};
    setWidths(next);
    if (persist) {
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Device storage is optional. */ }
    }
  }
  function handle(key:string, label=key) {
    return <span role="separator" aria-orientation="vertical" aria-label={"Ширина столбца «"+label+"»"} aria-valuenow={width(key)}
      aria-valuemin={60} aria-valuemax={1000} tabIndex={0} data-no-drag-scroll
      className="absolute inset-y-0 right-0 z-20 w-2 cursor-col-resize touch-none border-r border-slate-700 hover:border-cyan-400 focus:border-cyan-400"
      onKeyDown={e => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault(); resize(key,width(key)+(e.key === "ArrowRight" ? 12 : -12),true);
      }}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {key,x:e.clientX,width:width(key)};
      }}
      onPointerMove={e => {
        const d=drag.current;
        if (d?.key === key) resize(key,d.width+e.clientX-d.x,false);
      }}
      onPointerUp={e => {
        const d=drag.current;
        if (d?.key === key) resize(key,d.width+e.clientX-d.x,true);
        drag.current=null;
      }} onPointerCancel={() => {
        if (drag.current) resize(key,drag.current.width,false);
        drag.current=null;
      }} onLostPointerCapture={() => { drag.current=null; }} />;
  }
  return {width, handle};
}
