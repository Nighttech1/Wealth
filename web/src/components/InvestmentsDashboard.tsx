import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { CandlestickChart } from "lucide-react";
import {
  DONUT_COLORS,
  INVESTMENT_CATEGORIES,
  PORTFOLIO_TOTAL_PROFITABILITY,
  PORTFOLIO_TOTAL_RUB,
  PORTFOLIO_YEARS_PROFITABILITY_PERCENT,
} from "../data/investmentsCsv";
import {
  investmentCategorySeries,
  portfolioProfitSeries,
  portfolioValueSeries,
} from "../data/metricSeries";
import { usePointChange } from "../hooks/useMetricChange";
import { formatRub } from "../utils/format";
import { InvestmentsPortfolioTable } from "./investments/InvestmentsPortfolioTable";
import { PercentChange } from "./PercentChange";

function InvestmentMetricCard({
  label,
  value,
  change,
  valueClass,
}: {
  label: string;
  value: string;
  change: number | null;
  valueClass: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-white/5 px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-slate-500">{label}</p>
        <PercentChange value={change} />
      </div>
      <p className={`mt-1 font-mono text-xl ${valueClass}`}>{value}</p>
    </div>
  );
}

export function InvestmentsDashboard() {
  const portfolioChange = usePointChange(portfolioValueSeries);
  const profitChange = usePointChange(portfolioProfitSeries);

  const donutData = INVESTMENT_CATEGORIES.filter((c) => c.amountRub > 0).map((c) => ({
    name: c.type,
    value: c.amountRub,
    color: DONUT_COLORS[c.type] ?? "#64748b",
    series: investmentCategorySeries[c.type] ?? [c.amountRub],
  }));

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-10">
      <header className="glass-card p-6 md:p-8 shadow-glow">
        <div className="flex items-start gap-3">
          <CandlestickChart className="h-8 w-8 text-cyan-400" aria-hidden />
          <div>
            <h1 className="text-3xl font-bold text-white md:text-4xl">ИНВЕСТИЦИИ</h1>
            <p className="mt-1 text-slate-400">Вложения по категориям · данные из CSV</p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-end gap-6">
          <div>
            <div className="flex items-center gap-3">
              <p className="text-xs uppercase tracking-wider text-slate-500">
                Стоимость портфеля
              </p>
              <PercentChange value={portfolioChange} className="text-sm" />
            </div>
            <p className="font-mono text-4xl font-semibold text-cyan-400 md:text-5xl">
              {formatRub(PORTFOLIO_TOTAL_RUB)}
            </p>
          </div>
          <div className="flex flex-wrap gap-4">
            <InvestmentMetricCard
              label="Summary profitability"
              value={`${PORTFOLIO_TOTAL_PROFITABILITY >= 0 ? "+" : ""}${formatRub(PORTFOLIO_TOTAL_PROFITABILITY)}`}
              change={profitChange}
              valueClass={
                PORTFOLIO_TOTAL_PROFITABILITY >= 0 ? "text-green-400" : "text-red-400"
              }
            />
            <InvestmentMetricCard
              label="Years profitability"
              value={`${PORTFOLIO_YEARS_PROFITABILITY_PERCENT.toLocaleString("ru-RU", {
                minimumFractionDigits: 2,
              })}%`}
              change={profitChange}
              valueClass={
                PORTFOLIO_YEARS_PROFITABILITY_PERCENT >= 0
                  ? "text-green-400"
                  : "text-red-400"
              }
            />
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <section className="glass-card p-5 lg:col-span-4 md:p-6 shadow-glow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
            Распределение портфеля
          </h2>
          <div className="mt-4 h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius="55%"
                  outerRadius="82%"
                  paddingAngle={3}
                  stroke="transparent"
                >
                  {donutData.map((s) => (
                    <Cell key={s.name} fill={s.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v: number) => formatRub(v)}
                  contentStyle={{
                    background: "#10131A",
                    border: "1px solid #272A31",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-3 space-y-2">
            {donutData.map((s) => (
              <DonutLegendRow key={s.name} slice={s} />
            ))}
          </ul>
        </section>

        <div className="lg:col-span-8">
          <InvestmentsPortfolioTable />
        </div>
      </div>
    </main>
  );
}

function DonutLegendRow({
  slice,
}: {
  slice: { name: string; value: number; color: string; series: number[] };
}) {
  const change = usePointChange(slice.series);

  return (
    <li className="flex items-start justify-between gap-2 text-xs">
      <span className="flex min-w-0 items-start gap-1.5 text-slate-400">
        <span
          className="mt-1 h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: slice.color }}
        />
        <span className="break-words leading-snug">{slice.name}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5">
        <span className="font-mono text-slate-300">{formatRub(slice.value)}</span>
        <PercentChange value={change} />
      </span>
    </li>
  );
}
