import { useSettings } from "../../context/SettingsContext";
import {
  DEFAULT_YEAR_FINANCIAL_PARAMS,
  type YearFinancialParams,
} from "../../types/yearFinancialParams";

const DEFAULT_YEARS = () => {
  const current = new Date().getFullYear();
  return [current - 2, current - 1, current, current + 1];
};

export function YearFinancialParamsTable() {
  const { yearFinancialParams, setYearFinancialParam, addYearFinancialRow } = useSettings();

  const years = [...new Set([...DEFAULT_YEARS(), ...Object.keys(yearFinancialParams).map(Number)])].sort(
    (a, b) => a - b,
  );

  const renderInput = (
    year: number,
    field: keyof YearFinancialParams,
    value: number,
  ) => (
    <input
      type="number"
      step="0.1"
      min={0}
      max={100}
      value={Number.isFinite(value) ? value : ""}
      onChange={(e) => {
        const parsed = parseFloat(e.target.value.replace(",", "."));
        setYearFinancialParam(year, field, Number.isFinite(parsed) ? parsed : 0);
      }}
      className="w-full rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 font-mono text-sm text-slate-200 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
    />
  );

  return (
    <div className="mt-8 border-t border-slate-800 pt-6">
      <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Инфляция и базовый IRR по годам
      </h3>
      <p className="mt-2 text-sm text-slate-500">
        Укажите годовые ставки в процентах. Эти значения используются во вкладке «Финансовые показатели» актива: NPV дисконтируется по
        инфляции, плановый IRR берётся из базового IRR.
      </p>
      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-800/80">
        <table className="w-full min-w-[420px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/40 font-mono text-xs uppercase tracking-wider text-slate-500">
              <th className="px-4 py-3">Год</th>
              <th className="px-4 py-3">Инфляция</th>
              <th className="px-4 py-3">Базовый IRR</th>
            </tr>
          </thead>
          <tbody>
            {years.map((year) => {
              const params = yearFinancialParams[year] ?? DEFAULT_YEAR_FINANCIAL_PARAMS;
              return (
                <tr key={year} className="border-b border-slate-800/60">
                  <td className="px-4 py-3 font-mono text-slate-200">{year}</td>
                  <td className="px-4 py-3">{renderInput(year, "inflationPercent", params.inflationPercent)}</td>
                  <td className="px-4 py-3">{renderInput(year, "baseIrrPercent", params.baseIrrPercent)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        onClick={() => addYearFinancialRow(Math.max(...years) + 1)}
        className="mt-3 text-xs text-cyan-400 hover:text-cyan-300"
      >
        + Добавить год
      </button>
    </div>
  );
}
