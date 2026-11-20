import { formatPercentChange } from "../utils/percentChange";

interface PercentChangeProps {
  value: number | null;
  className?: string;
}

export function PercentChange({ value, className = "" }: PercentChangeProps) {
  if (value === null) {
    return (
      <span className={`font-mono text-xs text-slate-600 ${className}`}>—</span>
    );
  }

  const positive = value > 0;
  const negative = value < 0;
  const color = positive
    ? "text-green-400"
    : negative
      ? "text-red-400"
      : "text-slate-500";

  return (
    <span className={`shrink-0 font-mono text-xs font-semibold ${color} ${className}`}>
      {formatPercentChange(value)}
    </span>
  );
}
