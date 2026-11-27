import { useValuation } from "../../context/ValuationContext";

interface MetricSeriesTooltipProps {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string;
  valueFormat?: "money" | "percent" | "number";
}

const LABELS: Record<string, string> = {
  periodActual: "Факт",
  periodPlanned: "План",
  cumulativeActual: "Факт",
  cumulativePlanned: "План",
};

export function MetricSeriesTooltip({
  active,
  payload,
  label,
  valueFormat = "percent",
}: MetricSeriesTooltipProps) {
  const { money } = useValuation();
  if (!active || !payload?.length) return null;

  const formatValue = (v: number) => {
    if (valueFormat === "money") return money(v);
    if (valueFormat === "number") return v.toFixed(2);
    return `${v.toFixed(1)}%`;
  };

  return (
    <div className="rounded-xl border border-slate-700 bg-[#10131A] px-3 py-2.5 text-xs shadow-lg">
      {label && <p className="mb-1.5 font-medium text-slate-300">{label}</p>}
      <ul className="space-y-1">
        {payload.map((entry) => (
          <li key={entry.name} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-400">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {LABELS[entry.name] ?? entry.name}
            </span>
            <span className="font-mono text-slate-200">{formatValue(entry.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
