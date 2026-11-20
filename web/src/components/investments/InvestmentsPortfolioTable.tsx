import {
  BROKER_COMMISSION_PERCENT,
  FX_RATES,
  INVESTMENT_CATEGORIES,
  INVESTMENT_GOALS,
  INVESTMENT_RECOMMENDATIONS_BUY,
  INVESTMENT_RECOMMENDATIONS_NOTE,
  PORTFOLIO_TOTAL_PERCENT,
  PORTFOLIO_TOTAL_PROFITABILITY,
  PORTFOLIO_TOTAL_RUB,
  PORTFOLIO_YEARS_PROFITABILITY_PERCENT,
} from "../../data/investmentsCsv";
import { formatRub } from "../../utils/format";
import { DragScrollArea } from "../ui/DragScrollArea";

function profitClass(value: number): string {
  if (value > 0) return "text-green-400";
  if (value < 0) return "text-red-400";
  return "text-slate-400";
}

function formatPercent(value: number): string {
  return `${value.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`;
}

function formatAmount(value: number): string {
  return value.toLocaleString("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function InvestmentsPortfolioTable() {
  return (
    <section className="glass-card p-5 md:p-6 shadow-glow-sm">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Вложения по категориям
      </h2>
      <DragScrollArea
        axis="both"
        className="mt-4 max-h-[min(70vh,560px)] rounded-xl border border-slate-800/80"
      >
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-[#10131A]">
            <tr className="border-b border-slate-800">
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">
                Тип вложений
              </th>
              <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-400">
                Суммы вложений
              </th>
              <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-400">
                % от портфеля
              </th>
              <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-400">
                Summary profitability
              </th>
              <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-400">
                Years profitability, %
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-slate-800/60 bg-slate-900/40">
              <td colSpan={5} className="px-3 py-2 text-left text-xs text-slate-500">
                Финансовые цели: {INVESTMENT_GOALS.join(" · ")}
              </td>
            </tr>
            {INVESTMENT_CATEGORIES.map((row) => (
              <tr
                key={row.type}
                className="border-t border-slate-800/50 hover:bg-white/[0.02]"
              >
                <td className="px-3 py-2.5 text-left text-slate-200 break-words">
                  {row.type}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                  {formatAmount(row.amountRub)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-cyan-400/90">
                  {formatPercent(row.portfolioPercent)}
                </td>
                <td
                  className={`px-3 py-2.5 text-right font-mono ${profitClass(row.summaryProfitability)}`}
                >
                  {formatAmount(row.summaryProfitability)}
                </td>
                <td
                  className={`px-3 py-2.5 text-right font-mono ${profitClass(row.yearsProfitabilityPercent)}`}
                >
                  {formatPercent(row.yearsProfitabilityPercent)}
                </td>
              </tr>
            ))}
            <tr className="border-t border-cyan-500/30 bg-cyan-500/5 font-semibold">
              <td className="px-3 py-2.5 text-left text-white">Итого</td>
              <td className="px-3 py-2.5 text-right font-mono text-cyan-400">
                {formatRub(PORTFOLIO_TOTAL_RUB)}
              </td>
              <td className="px-3 py-2.5 text-right font-mono text-cyan-400">
                {formatPercent(PORTFOLIO_TOTAL_PERCENT)}
              </td>
              <td
                className={`px-3 py-2.5 text-right font-mono ${profitClass(PORTFOLIO_TOTAL_PROFITABILITY)}`}
              >
                {formatAmount(PORTFOLIO_TOTAL_PROFITABILITY)}
              </td>
              <td
                className={`px-3 py-2.5 text-right font-mono ${profitClass(PORTFOLIO_YEARS_PROFITABILITY_PERCENT)}`}
              >
                {formatPercent(PORTFOLIO_YEARS_PROFITABILITY_PERCENT)}
              </td>
            </tr>
            <tr className="border-t border-slate-800/50">
              <td className="px-3 py-2 text-left text-slate-400">Комиссия брокера</td>
              <td className="px-3 py-2 text-right font-mono text-slate-400" colSpan={4}>
                {formatPercent(BROKER_COMMISSION_PERCENT)}
              </td>
            </tr>
            {FX_RATES.map((fx) => (
              <tr key={fx.pair} className="border-t border-slate-800/50">
                <td className="px-3 py-2 text-left text-slate-400">{fx.pair}</td>
                <td className="px-3 py-2 text-right font-mono text-slate-300">
                  {formatAmount(fx.rate)} ₽
                </td>
                <td colSpan={3} className="px-3 py-2 text-left text-xs text-slate-500">
                  {fx.note}
                </td>
              </tr>
            ))}
            <tr className="border-t border-slate-800/50">
              <td colSpan={5} className="px-3 py-3 text-left text-xs leading-relaxed text-slate-500">
                <span className="font-semibold text-slate-400">Рекомендации на 09.25: </span>
                {INVESTMENT_RECOMMENDATIONS_NOTE}
                <ul className="mt-2 list-inside list-disc space-y-0.5">
                  {INVESTMENT_RECOMMENDATIONS_BUY.map((item) => (
                    <li key={item} className="break-words text-slate-400">
                      {item}
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          </tbody>
        </table>
      </DragScrollArea>
    </section>
  );
}
