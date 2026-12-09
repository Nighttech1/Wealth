import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { annualPercent } from "./annualInvestmentReturn";
import type { PeriodFact } from "./periodResult";
import { effectivePeriodRate } from "./periodResultRates";

export function XirrDialog({ fact, scope, close }: {fact: PeriodFact; scope: string; close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const money = new Intl.NumberFormat("ru-RU", {style:"currency", currency:fact.currency});
  const date = (day: string) => day ? day.split("-").reverse().join(".") : "—";
  const flows = fact.investorFlows.filter(flow => flow.amount !== 0 || flow.valuation)
    .sort((a,b) => a.day.localeCompare(b.day));
  const period = effectivePeriodRate(fact.annualRate, flows);
  return <dialog ref={dialog} className="wealth-result-dialog" aria-label="Расчёт XIRR" onCancel={close}>
    <div className="flex items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Расчёт XIRR</h2><p className="text-sm text-slate-300">{scope}</p></div>
      <button type="button" autoFocus aria-label="Закрыть расчёт XIRR" onClick={close}><X size={20}/></button>
    </div>
    <p className="mt-3 text-sm">XIRR показывает годовую ставку по фактическим датам денежных потоков до последней оценки. На коротком отрезке годовая ставка может сильно отличаться от результата за сам период.</p>
    <dl className="my-4 grid grid-cols-2 gap-3 text-sm">
      <div><dt className="text-slate-400">Годовая ставка</dt><dd className="text-lg tabular-nums">{annualPercent(fact.annualRate)}</dd></div>
      <div><dt className="text-slate-400">Доходность за {period.days || "—"} дн.</dt><dd className="text-lg tabular-nums">{annualPercent(period.rate)}</dd></div>
      <div><dt className="text-slate-400">Результат за период</dt><dd>{fact.amount == null ? "—" : money.format(fact.amount)}</dd></div>
      <div><dt className="text-slate-400">Период отчёта</dt><dd>{date(fact.periodStart)} – {date(fact.asOf)}</dd></div>
    </dl>
    {fact.annualRate == null && <p className="my-3 text-sm text-amber-200">{fact.reason ||
      (!fact.exactFlowDates ? "Для части операций известен только месяц. Для XIRR нужны точные даты." :
        "Для этих потоков не удалось получить единственную ставку. Проверь даты и оценки в таблице.")}</p>}
    <p className="rounded-lg bg-slate-950/70 p-3 font-mono text-xs" aria-label="Формула XIRR">Σ CFᵢ / (1 + r)^((dᵢ − d₀) / 365) = 0</p>
    <p className="my-3 text-sm text-slate-300">CFᵢ — сумма на дату dᵢ, d₀ — дата первого ненулевого потока, r — годовая ставка. Начальная оценка и вложения идут со знаком минус, выводы и конечная оценка — со знаком плюс. Купоны и дивиденды на брокерском счёте уже учтены в его стоимости. Доходность за период равна (1 + r)^(дни / 365) − 1.</p>
    {fact.annualRate === -100 && !flows.some(flow=>flow.amount>0) &&
      <p className="my-2 text-sm">При подтверждённой полной потере и отсутствии выплат показано предельное значение −100%.</p>}
    {!!flows.length && <table className="w-full text-sm tabular-nums">
      <caption className="mb-2 text-left font-semibold">Потоки расчёта</caption>
      <thead className="text-left text-slate-400"><tr><th scope="col">Дата</th><th scope="col">Операция</th><th scope="col" className="text-right">Сумма</th></tr></thead>
      <tbody>{flows.map((flow,i) => <tr key={i} className="border-t border-slate-700">
        <td className="py-2 pr-2 align-top whitespace-nowrap">{date(flow.day)}</td>
        <td className="py-2 pr-2">{flow.label ?? "Денежный поток"}</td>
        <td className="py-2 text-right align-top whitespace-nowrap">{money.format(flow.amount)}</td>
      </tr>)}</tbody>
    </table>}
  </dialog>;
}
