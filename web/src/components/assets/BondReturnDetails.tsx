import type { Holding } from "./portfolioBook";
import { annualPercent } from "./annualInvestmentReturn";
import { bondQuote, bondYield } from "./bondYield";

type Props = { item: Holding; observedAt?: string };
const amountFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const display = (n: number | null, code: string) =>
  n == null || !Number.isFinite(n) ? "—" : amountFormat.format(n) + " " + code.toUpperCase();
const date = (value?: string) => value ? value.split("-").reverse().join(".") : "";

export function BondYield({item, observedAt}: Props) {
  const {rate, reason} = bondYield(item, observedAt);
  const projection = item.bondProjection;
  const offer = !!projection?.offer || projection?.terms?.horizon === "offer";
  const horizon = offer ? projection?.offer ?? projection?.terms?.maturity : projection?.terms?.maturity ?? projection?.maturity;
  return <details className="wealth-receipts text-xs" data-no-drag-scroll>
    <summary aria-label={(offer ? "Ставка к оферте" : "Ставка к погашению") + " · " + annualPercent(rate)}>
      {annualPercent(rate)}
      {horizon && <small className="block text-xs text-slate-400">{offer ? "Оферта " : "До "}{date(horizon)}</small>}
    </summary>
    <div className="min-w-0 whitespace-normal py-1 text-left leading-normal text-slate-400">
      {offer ? "К исполнению оферты" : "К погашению"} {date(horizon)}{projection?.asOf && " · оценка " + date(projection.asOf)}.
      {" "}{reason || "Эффективная годовая ставка по цене с НКД. ACT/365, годовая капитализация. Предполагает выплаты по графику и реинвестирование купонов по этой ставке, до налогов и комиссий."}
    </div>
  </details>;
}

type BondFact = {
  amount: number | null;
  accruedChange: number | null;
  priceChange: number | null;
  coupons: number | null;
  redemptions: number | null;
  fees: number | null;
  taxes: number | null;
};

export function BondReturnDetails({item, observedAt, fact, currency}: Props & {fact: BondFact; currency:string}) {
  const projection = item.bondProjection;
  const quoteUnit = item.currency || "";
  const {clean,points} = bondQuote(item);
  const nominal = projection?.nominal == null ? null : Number(projection.nominal);
  const priceWithoutAccrual = fact.priceChange == null || fact.accruedChange == null
    ? null : fact.priceChange - fact.accruedChange;
  const numbers = [
    ["Чистая цена за бумагу", display(clean,quoteUnit)],
    ["Остаточный номинал", display(nominal,projection?.currency ?? quoteUnit)],
    ["НКД на бумагу", display(item.accrued == null ? null : Number(item.accrued),quoteUnit)],
    ["Изменение НКД за период", display(fact.accruedChange,currency)],
    ["Итог переоценки и сделок без изменения НКД", display(priceWithoutAccrual,currency)],
    ["Получено купонами", display(fact.coupons,currency)],
    ["Возвращено номинала", display(fact.redemptions,currency)],
    ["Комиссии", display(fact.fees,currency)],
    ["Налоги", display(fact.taxes,currency)],
  ];
  if (points != null) numbers.splice(1,0,["Цена в % от номинала",annualPercent(points)]);
  return <div className="space-y-2 text-sm">
    <p className="text-slate-400">После выплаты купона НКД снижается, а полученный купон прибавляется к итогу. Чистая цена и ставка к погашению показываются отдельно.</p>
    <dl className="space-y-1">{numbers.map(([label,value])=>
      <div key={label} className="flex items-baseline justify-between gap-3">
        <dt className="text-slate-400">{label}</dt><dd className="tabular-nums">{value}</dd>
      </div>)}</dl>
    <BondYield item={item} observedAt={observedAt} />
  </div>;
}
