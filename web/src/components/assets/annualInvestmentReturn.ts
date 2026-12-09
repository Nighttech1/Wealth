import type { BookPortfolio } from "./portfolioBook";
import type { PortfolioPeriodResult } from "./periodResult";

export { uniqueAnnualRate as annualMoneyWeightedRate } from "./periodResultRates";

const percent = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2});
export const annualPercent = (n: number | null) => n == null ? "—" : percent.format(n) + " %";

export type CoverageRow = {
  id: string; account: string; name: string; rate: number | null; reason: string;
  value: number | null; from: string; through: string;
};

export function actualPositionReturns(portfolios: BookPortfolio[], reports: PortfolioPeriodResult[]) {
  const rows: CoverageRow[] = portfolios.flatMap((portfolio, index) =>
    (reports[index]?.positions ?? [])
      .filter(({item,closed}) => !closed && item.cashUnit !== "RUB" && item.assetKind !== "Задолженность по счёту")
      .map(fact => ({
        id:fact.item.id, account:portfolio.title, name:fact.item.name, value:fact.closing,
        rate:fact.annualRate, from:fact.periodStart, through:fact.asOf,
        reason:fact.annualRate != null ? "" : fact.reason || (!fact.exactFlowDates
          ? "Для части операций известен только месяц."
          : "Датированные потоки не дают однозначной годовой ставки."),
      }))
  );
  const rates = rows.flatMap(row => row.rate == null ? [] : [row.rate]).sort((a,b)=>a-b);
  const covered = rates.length;
  const median = covered ? (rates[Math.floor((covered-1)/2)]+rates[Math.floor(covered/2)])/2 : null;
  const priced = rows.filter(row=>row.value!=null && row.value>=0);
  const pricedTotal = priced.reduce((sum,row)=>sum+row.value!,0);
  const coveredTotal = priced.reduce((sum,row)=>sum+(row.rate==null ? 0 : row.value!),0);
  return {rows, median, covered, eligible:rows.length, pricedCount:priced.length,
    pricedCoverage:pricedTotal>0 ? 100*coveredTotal/pricedTotal : null};
}
