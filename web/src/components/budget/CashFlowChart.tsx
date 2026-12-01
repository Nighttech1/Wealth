import { useMemo, useState } from "react";
import {
  buildCashFlowForFiscalYear,
  sliceCashFlowHistory,
} from "../../data/cashFlowExtended";
import { useBudget } from "../../context/BudgetContext";
import { formatCompact, formatBudgetRub } from "../../utils/format";
import { YearStepper } from "../ui/YearStepper";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type CashFlowChartRange = 3 | 6 | 12 | 24 | 36 | 60;

const RANGE_OPTIONS: { months: CashFlowChartRange; label: string }[] = [
  { months: 3, label: "3 мес." },
  { months: 6, label: "6 мес." },
  { months: 12, label: "12 мес." },
  { months: 24, label: "2 года" },
  { months: 36, label: "3 года" },
  { months: 60, label: "5 лет" },
];

import type { BudgetTableRow } from "../../data/budget2025";

export function CashFlowChart({rowsByYear}:{rowsByYear:Record<string,BudgetTableRow[]>}) {
  const { years, selectedYear, setSelectedYear } = useBudget();
  const [range, setRange] = useState<CashFlowChartRange>(6);
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);

  const fullHistory = useMemo(
    () => buildCashFlowForFiscalYear(selectedYear, rowsByYear),
    [rowsByYear, selectedYear],
  );

  const history = useMemo(
    () => sliceCashFlowHistory(range, fullHistory),
    [range, fullHistory],
  );

  return (
    <section className="glass-card flex h-full flex-col p-5 md:p-6" aria-label="График Cash Flow">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
            Cash Flow
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Поступления и списания по операциям · линия — разница за месяц
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <YearStepper
            year={selectedYear}
            onYearChange={setSelectedYear}
            minYear={minYear}
            maxYear={maxYear}
          />
          <div
            className="flex flex-wrap gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-1"
            role="group"
            aria-label="Масштаб графика"
          >
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.months}
              type="button"
              onClick={() => setRange(opt.months)}
              className={`rounded-md px-2 py-1 font-mono text-[10px] transition sm:text-xs ${
                range === opt.months
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {opt.label}
            </button>
          ))}
          </div>
        </div>
      </div>
      <div className="mt-4 min-h-[280px] flex-1 w-full md:min-h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={history}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            barGap={0}
            barCategoryGap="10%"
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#272A31" vertical={false} />
            <XAxis
              dataKey="month"
              tick={{ fill: "#94a3b8", fontSize: 10 }}
              axisLine={{ stroke: "#3f3f46" }}
              tickLine={false}
              interval={range <= 6 ? 0 : range <= 12 ? 1 : "preserveStartEnd"}
            />
            <YAxis
              tick={{ fill: "#64748b", fontSize: 10 }}
              tickFormatter={(v) => formatCompact(v)}
              axisLine={false}
              tickLine={false}
              width={48}
            />
            <Tooltip
              contentStyle={{
                background: "#10131A",
                border: "1px solid #272A31",
                borderRadius: 12,
                fontSize: 12,
              }}
              formatter={(value: number, name: string) => {
                const labels: Record<string, string> = {
                  income: "Доход",
                  expense: "Расход",
                  netFlow: "Чистый поток",
                };
                return [formatBudgetRub(value), labels[name] ?? name];
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
              formatter={(value) =>
                value === "income"
                  ? "Доход"
                  : value === "expense"
                    ? "Расход"
                    : "Чистый поток"
              }
            />
            <Bar
              dataKey="income"
              fill="#4ade80"
              radius={[2, 2, 0, 0]}
              maxBarSize={range <= 12 ? 22 : 14}
              opacity={0.9}
            />
            <Bar
              dataKey="expense"
              fill="#fb7185"
              radius={[2, 2, 0, 0]}
              maxBarSize={range <= 12 ? 22 : 14}
              opacity={0.9}
            />
            <Line
              type="monotone"
              dataKey="netFlow"
              stroke="#22d3ee"
              strokeWidth={2}
              dot={range <= 12 ? { fill: "#22d3ee", r: 3, strokeWidth: 0 } : false}
              activeDot={{ r: 5, fill: "#67e8f9" }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
