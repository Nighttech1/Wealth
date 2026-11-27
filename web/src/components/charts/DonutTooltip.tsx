import { formatRub } from "../../utils/format";

interface DonutTooltipProps {
  formatValue?: (n:number)=>string;
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
}

/** Подсказка для donut-диаграмм — светлый текст на тёмном фоне */
export function DonutTooltip({ active, payload, formatValue=formatRub }: DonutTooltipProps) {
  if (!active || !payload?.length) return null;

  const entry = payload[0];
  const name = entry.name ?? "";
  const value = entry.value ?? 0;

  return (
    <div className="rounded-xl border border-slate-700 bg-[#10131A] px-3 py-2.5 text-xs shadow-lg">
      {name && <p className="mb-1 font-medium text-white">{name}</p>}
      <p className="font-mono text-slate-100">{formatValue(value)}</p>
    </div>
  );
}
