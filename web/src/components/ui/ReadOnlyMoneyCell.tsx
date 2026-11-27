import { formatReadOnlyMoney } from "../../utils/planFactAutomation";

const READONLY_CELL =
  "inline-block whitespace-nowrap px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-400";

interface ReadOnlyMoneyCellProps {
  value: number;
  formatValue?: (value: number) => string;
  className?: string;
  /** Голубой контур — значение рассчитано автоматически (капитализация) */
  capLocked?: boolean;
  title?: string;
}

export function ReadOnlyMoneyCell({
  value,
  formatValue = formatReadOnlyMoney,
  className = "",
  capLocked = false,
  title = "Заполняется автоматически",
}: ReadOnlyMoneyCellProps) {
  const capClass = capLocked
    ? "block w-full min-w-[72px] rounded border border-cyan-500/70 bg-cyan-500/5 px-1.5 py-0.5"
    : "";

  return (
    <span
      className={`${READONLY_CELL} ${capClass} ${className}`}
      title={title}
      aria-readonly
    >
      {formatValue(value)}
    </span>
  );
}
