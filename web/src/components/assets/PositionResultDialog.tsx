import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { BondReturnDetails } from "./BondReturnDetails";
import { showMoney, showNumber, statusNames, type PositionResult } from "./positionResultView";
import type { PortfolioPeriodResult } from "./periodResult";

export const shortDay = (value:string) => value.slice(0,10).split("-").reverse().join(".");
interface Props {
  position:PositionResult;
  report:PortfolioPeriodResult;
  accountName:string;
  isBroker:boolean;
  forecast:number|null;
  observedAt?:string;
  dismiss:()=>void;
}
export function PositionResultDialog({ position: p, report, accountName, isBroker, forecast, observedAt, dismiss }:Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const rows: [string, number|null][] = [
    ["Стоимость в начале периода",p.opening], ["Стоимость в конце периода",p.closing],
    ["Покупки",p.purchases], ["Продажи",p.sales], ["Возврат номинала",p.redemptions],
    ["Стоимость перенесённых в позицию бумаг",p.deposits], ["Стоимость перенесённых из позиции бумаг",p.withdrawals],
    ["Получено выплатами",p.received], ["Комиссии",p.fees], ["Налоги",p.taxes],
    ["Изменение стоимости за вычетом сделок и переводов",p.priceChange],
  ];
  return <dialog ref={dialog} onCancel={dismiss} onClick={e=>{if(e.target===dialog.current)dismiss();}}
    aria-labelledby={titleId} className="wealth-result-dialog">
    <div className="flex items-start justify-between gap-2">
      <div><h3 id={titleId} className="text-lg font-semibold">{p.item.name}</h3>
        <p className="text-sm text-slate-400">{accountName} · {shortDay(report.start)} — {shortDay(report.end)}</p></div>
      <button type="button" aria-label="Закрыть расшифровку" onClick={dismiss} autoFocus><X size={20}/></button>
    </div>
    <div className="wealth-result-hero" data-status={p.status}>
      <span>Итог за период</span><strong>{showMoney(p.amount,report.currency,true)}</strong>
      <span>{statusNames[p.status]}{p.closed && " · Позиция закрыта"}</span>
    </div>
    <p className="mb-2 text-sm text-slate-300">Итог = изменение стоимости с учётом сделок и переводов + выплаты − комиссии − налоги.</p>
    {p.reason && <p className="my-2 text-sm text-amber-200">{p.reason}</p>}
    <dl className="wealth-attribution">{rows.map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{showMoney(value,report.currency)}</dd></div>)}
      {p.localCurrency && (p.localCurrency.toUpperCase() !== "RUB" || report.currency !== "RUB") && <>
        <div><dt>Итог в валюте актива</dt><dd>{showMoney(p.localAmount,p.localCurrency.toUpperCase(),true)}</dd></div>
        {p.localCurrency.toUpperCase() !== "RUB" && <div><dt>Итог в рублях</dt><dd>{showMoney(p.rubAmount,"RUB",true)}</dd></div>}
        <div><dt>Влияние курса</dt><dd>{showMoney(p.fxEffect,report.currency,true)}</dd></div>
      </>}
      <div><dt>Доходность за период{p.method && " · " + p.method}</dt><dd>{p.percent == null ? "—" : showNumber(p.percent,true)+" %"}</dd></div>
      {p.fifoRealized != null && <div><dt>Реализовано с покупки · FIFO</dt><dd>{showMoney(p.fifoRealized,report.currency,true)}</dd></div>}
      {p.fifoCostRemaining != null && <div><dt>Стоимость оставшихся партий · FIFO</dt><dd>{showMoney(p.fifoCostRemaining,report.currency)}</dd></div>}
      <div><dt>Личная ставка · XIRR, годовых</dt><dd>{p.annualRate == null ? "—" : showNumber(p.annualRate,true)+" %"}</dd></div>
    </dl>
    {p.percentReason && <p className="my-2 text-sm text-slate-400">{p.percentReason}</p>}
    <p className="mt-2 text-xs text-slate-400">Период наблюдения · {p.days} дн. · данные на {shortDay(p.asOf)}{p.origin && " · " + p.origin}</p>
    {isBroker && <p className="mt-1 text-xs text-slate-400">{p.taxNote}</p>}
    <details className="mt-3 text-sm text-slate-300"><summary className="cursor-pointer py-1">Параметры позиции и прогноз</summary>
      <dl className="wealth-attribution">
        <div><dt>Количество сейчас</dt><dd>{p.item.quantity == null ? "—" : showNumber(Number(p.item.quantity))}</dd></div>
        <div><dt>Средняя цена покупки</dt><dd>{p.item.averagePrice == null || !p.item.currency ? "—" : showMoney(Number(p.item.averagePrice),p.item.currency.toUpperCase())}</dd></div>
        <div><dt>Цена сейчас</dt><dd>{p.item.price == null || !p.item.currency ? "—" : showMoney(Number(p.item.price),p.item.currency.toUpperCase())}</dd></div>
        <div><dt>Прогноз выплат на следующие 12 месяцев</dt><dd>{showMoney(forecast, report.currency)}</dd></div>
      </dl>
    </details>
    {p.item.assetKind === "Облигации" && <BondReturnDetails item={p.item} fact={p} observedAt={observedAt} currency={report.currency}/>}
  </dialog>;
}
