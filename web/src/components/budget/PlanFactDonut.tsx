import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatBudgetRub } from "../../utils/format";
import { DonutTooltip } from "../charts/DonutTooltip";
import { PercentChange } from "../PercentChange";

interface Slice {
  name: string;
  value: number;
  color: string;
}

interface PlanFactDonutProps {
  title: string;
  planLabel: string;
  factLabel: string;
  planTotal: number;
  factTotal: number;
  planSlices: Slice[];
  factSlices: Slice[];
  factTotalChange?: number | null;
  /** false — только донат «План» (текущий и будущие месяцы) */
  showFact?: boolean;
}

export function PlanFactDonut({
  title,
  planLabel,
  factLabel,
  planTotal,
  factTotal,
  planSlices,
  factSlices,
  factTotalChange,
  showFact = true,
}: PlanFactDonutProps) {
  return (
    <section className="glass-card p-5 md:p-6 shadow-glow-sm">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
        {title}
      </h2>
      {!showFact && (
        <p className="mt-1 text-xs text-slate-500">
          Факт доступен только для прошедших месяцев
        </p>
      )}
      <div
        className={`mt-4 grid gap-6 ${showFact ? "sm:grid-cols-2" : "grid-cols-1"}`}
      >
        <DonutHalf
          label={planLabel}
          total={planTotal}
          slices={planSlices}
          totalClass="text-slate-300"
        />
        {showFact ? (
          <DonutHalf
            label={factLabel}
            total={factTotal}
            slices={factSlices}
            totalClass="text-cyan-400"
            totalChange={factTotalChange}
          />
        ) : null}
      </div>
    </section>
  );
}

function DonutHalf({
  label,
  total,
  slices,
  totalClass,
  totalChange,
}: {
  label: string;
  total: number;
  slices: Slice[];
  totalClass: string;
  totalChange?: number | null;
}) {
  const data = slices.filter((s) => s.value > 0);

  return (
    <div>
      <p className="text-center text-xs font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </p>
      <div className="mt-1 flex items-center justify-center gap-2">
        <p className={`font-mono text-lg ${totalClass}`}>{formatBudgetRub(total)}</p>
        {totalChange !== undefined && <PercentChange value={totalChange} />}
      </div>
      <div className="mt-2 h-[180px]">
        <ResponsiveContainer key={`${label}-${total}-${data.length}`} width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="52%"
              outerRadius="78%"
              paddingAngle={2}
              stroke="transparent"
            >
              {data.map((s) => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Pie>
            <Tooltip content={<DonutTooltip formatValue={formatBudgetRub} />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 space-y-1">
        {slices.filter(s => s.value !== 0).map((s) => (
          <li key={s.name} className="flex items-start justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-start gap-1.5 text-slate-400">
              <span
                className="mt-1 h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              <span className="break-words leading-snug">{s.name}</span>
            </span>
            <span className="shrink-0 font-mono text-slate-500">{formatBudgetRub(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
