import { useValuation } from "../../context/ValuationContext";

interface PortfolioValueTooltipProps {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string;
}

const LABELS: Record<string, string> = {
  value: "Стоимость",
  contributions: "Пополнения",
};

export function PortfolioValueTooltip({ active, payload, label }: PortfolioValueTooltipProps) {
  const { money } = useValuation();
  if (!active || !payload?.length) return null;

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
            <span className="font-mono text-slate-200">{money(entry.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
