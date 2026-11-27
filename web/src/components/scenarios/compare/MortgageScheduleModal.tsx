import { Fragment, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Building2, X } from "lucide-react";
import type { RealEstateScenarioParams } from "../../../types/investmentScenario";
import type { MortgageScheduleRow } from "../../../types/mortgageSchedule";
import { resolveDownPayment } from "../../../utils/investmentScenarioEngine";
import {
  applyLoanBodyFactAnchor,
  applyMortgagePaymentFactAnchor,
  type OverpaymentStrategy,
} from "../../../utils/mortgageSchedule";
import { CommitMoneyInput, MoneyInput } from "../../ui/MoneyInput";
import { ReadOnlyMoneyCell } from "../../ui/ReadOnlyMoneyCell";
import { OverpaymentChoiceModal, type OverpaymentChoiceState } from "./OverpaymentChoiceModal";

interface MortgageScheduleModalProps {
  open: boolean;
  scenarioName: string;
  params: RealEstateScenarioParams;
  schedule: MortgageScheduleRow[];
  onClose: () => void;
  onScheduleChange: (rows: MortgageScheduleRow[]) => void;
}

const TH = "px-2 py-1 text-center text-[10px] font-medium text-slate-500 whitespace-nowrap";
const TD = "px-1 py-0.5 text-center align-middle whitespace-nowrap";
const INPUT =
  "w-full min-w-[72px] rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums";

export function MortgageScheduleModal({
  open,
  scenarioName,
  params,
  schedule,
  onClose,
  onScheduleChange,
}: MortgageScheduleModalProps) {
  const [overpaymentChoice, setOverpaymentChoice] = useState<OverpaymentChoiceState | null>(null);

  const grouped = useMemo(() => {
    const groups: { year: string; rows: { row: MortgageScheduleRow; index: number }[] }[] = [];
    for (let i = 0; i < schedule.length; i++) {
      const row = schedule[i]!;
      const year = row.period.split(" ").slice(1).join(" ") || row.period;
      const last = groups[groups.length - 1];
      if (last && last.year === year) {
        last.rows.push({ row, index: i });
      } else {
        groups.push({ year, rows: [{ row, index: i }] });
      }
    }
    return groups;
  }, [schedule]);

  if (!open) return null;

  const initialLoanPrincipal = Math.max(
    0,
    params.propertyValue -
      resolveDownPayment(params.downPayment, params.downPaymentIsPercent, params.propertyValue),
  );

  const applyPayment = (index: number, value: number, strategy: OverpaymentStrategy) => {
    const next = applyMortgagePaymentFactAnchor(
      schedule,
      index,
      value,
      params.mortgageRate,
      initialLoanPrincipal,
      strategy,
    );
    onScheduleChange(next);
  };

  const handlePaymentCommit = (index: number, value: number) => {
    const row = schedule[index]!;
    const basePayment = row.mortgagePaymentPlan;

    if (value > basePayment) {
      setOverpaymentChoice({
        index,
        payment: value,
        basePayment,
        excess: value - basePayment,
        period: row.period,
      });
      return;
    }

    applyPayment(index, value, "reduce_payment");
  };

  const handleOverpaymentChoose = (strategy: OverpaymentStrategy) => {
    if (!overpaymentChoice) return;
    applyPayment(overpaymentChoice.index, overpaymentChoice.payment, strategy);
    setOverpaymentChoice(null);
  };

  const handleOverpaymentCancel = () => {
    setOverpaymentChoice(null);
  };

  const handleLoanBodyFact = (index: number, value: number) => {
    const next = applyLoanBodyFactAnchor(schedule, index, value, params.mortgageRate);
    onScheduleChange(next);
  };

  const modal = (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4" role="dialog" aria-modal>
      <button type="button" className="absolute inset-0 bg-black/75 backdrop-blur-md" onClick={onClose} />
      <div className="glass-card relative z-10 flex max-h-[90vh] w-full max-w-5xl flex-col p-6 shadow-glow">
        <div className="mb-4 flex shrink-0 items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-violet-400">
              <Building2 className="h-5 w-5" />
              <h3 className="text-lg font-semibold text-white">Расписание ипотеки — {scenarioName}</h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Суммы в рублях. Если «платёж факт» больше базового — приложение спросит, куда направить переплату. Изменение
              «тело кредита факт» пересчитывает будущие месяцы автоматически.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:text-cyan-400">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-800">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-950/95 backdrop-blur">
              <tr>
                <th className={TH}>Период</th>
                <th className={TH}>Стоимость план</th>
                <th className={TH}>Стоимость факт</th>
                <th className={TH}>Платёж план</th>
                <th className={TH}>Платёж факт</th>
                <th className={TH}>Тело кредита план</th>
                <th className={TH}>Тело кредита факт</th>
              </tr>
            </thead>
            <tbody>
              {grouped.map(({ year, rows }) => (
                <Fragment key={`y-${year}`}>
                  <tr className="bg-slate-900/80">
                    <td colSpan={7} className="px-2 py-1 text-left text-[10px] font-semibold text-slate-400">
                      {year}
                    </td>
                  </tr>
                  {rows.map(({ row, index }) => (
                    <tr key={row.period} className="border-t border-slate-800/50">
                      <td className={`${TD} text-slate-400`}>{row.period}</td>
                      <td className={TD}>
                        <ReadOnlyMoneyCell value={row.propertyValuePlan} />
                      </td>
                      <td className={TD}>
                        <ReadOnlyMoneyCell value={row.propertyValueFact} />
                      </td>
                      <td className={TD}>
                        <ReadOnlyMoneyCell value={row.mortgagePaymentPlan} />
                      </td>
                      <td className={TD}>
                        <CommitMoneyInput
                          value={row.mortgagePaymentFact}
                          onCommit={(v) => handlePaymentCommit(index, v)}
                          className={INPUT}
                        />
                      </td>
                      <td className={TD}>
                        <ReadOnlyMoneyCell value={row.loanBodyPlan} />
                      </td>
                      <td className={TD}>
                        <MoneyInput
                          value={row.loanBodyFact}
                          onValueChange={(v) => handleLoanBodyFact(index, v)}
                          className={INPUT}
                        />
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex shrink-0 justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-sm text-cyan-300 hover:bg-cyan-500/20"
          >
            Готово
          </button>
        </div>
      </div>

      {overpaymentChoice && (
        <OverpaymentChoiceModal
          state={overpaymentChoice}
          onChoose={handleOverpaymentChoose}
          onCancel={handleOverpaymentCancel}
        />
      )}
    </div>
  );

  return createPortal(modal, document.body);
}
