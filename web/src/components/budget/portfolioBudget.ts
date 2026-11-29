import type { BudgetTableRow } from "../../data/budget2025";
import { BUDGET_MONTHS } from "../../data/budget2025";
import type { AssetDetailData } from "../../utils/assetDetailStore";
import { loadAssetDetail } from "../../utils/assetDetailStore";
import { parseMonthPeriod } from "../../utils/planFactAutomation";
import { recalculateBudgetRollups } from "../../utils/budgetRollups";
import { brokerDynamicsReturn } from "../assets/brokerDynamicsReturn";
import type { BookPortfolio } from "../assets/portfolioBook";
import { budgetMonthKey, type FactRow } from "./useOperationFact";

export const portfolioBudgetId = (id:string, incoming:boolean) => "portfolio:"+(incoming ? "in:" : "out:")+id;
const cents = (n:number) => Math.round(n*100)/100;
const observed = (n:number|string|null|undefined) => n == null ? null : Number(n);

function manualCash(details:(AssetDetailData|null)[], year:number, month:number) {
  const matches = (period:string) => {
    const date = parseMonthPeriod(period);
    return date?.year === year && date.month === month;
  };
  let deposit=0, withdrawal=0, gain=0, known=false;
  for (const data of details) {
    for (const row of data?.valueRows ?? []) {
      if (row.granularity !== "month" || !matches(row.period)) continue;
      known=true;
      deposit+=Math.max(0,row.contributionFact); withdrawal+=Math.max(0,-row.contributionFact);
      gain+=row.growthFact;
    }
    for (const row of data?.profitRows ?? []) {
      if (row.granularity === "month" && matches(row.period)) { known=true; gain+=row.fact; }
    }
  }
  return known ? {expense:cents(deposit), income:cents(Math.min(withdrawal,Math.max(0,gain)))} : {expense:null,income:null};
}

export function portfolioBudgetLines(book:BookPortfolio[], fiscalYear:number, today:string) {
  const lines:BudgetTableRow[]=[];
  for (const portfolio of book) {
    const source=portfolio.source;
    const details=source ? [] : portfolio.items.map(item => loadAssetDetail(item.id,"fact"));
    const cash=BUDGET_MONTHS.map((label,i) => {
      const id=budgetMonthKey(fiscalYear,i);
      const year=Number(id.slice(0,4)), month=Number(id.slice(-2))-1;
      if (id > today) return {income:null,expense:null};
      if (!source) return manualCash(details,year,month);
      if (source.origin !== "broker") return {income:null,expense:null};
      const entry=source.budget_cash?.[id];
      const since=source.roi_since?.slice(0,10);
      const covered=!!since && since<=id+"-01" && id<=source.observed_at.slice(0,7);
      const expense=entry && "deposit" in entry ? observed(entry.deposit) : covered ? 0 : null;
      const withdrawn=entry && "withdrawal" in entry ? observed(entry.withdrawal) : covered ? 0 : null;
      if (!withdrawn) return {income:withdrawn,expense};
      const period={id,label,calendarMonths:[{id,label,year,month,monthName:label}]};
      const gain=brokerDynamicsReturn(source,portfolio.items,period,true).gain;
      return {expense,income:gain == null ? null : cents(Math.min(withdrawn,Math.max(0,gain)))};
    });
    for (const incoming of [true,false]) {
      lines.push({id:portfolioBudgetId(portfolio.id,incoming), label:portfolio.title,kind:"line",
        indent:1,months:cash.map(c => incoming ? c.income : c.expense)});
    }
  }
  return lines;
}

export function withPortfolioLines(base:BudgetTableRow[], lines:BudgetTableRow[]) {
  const result=base.slice();
  for (const incoming of [true,false]) {
    const root = result.findIndex(r => r.id === (incoming ? "income" : "expenses"));
    if (root < 0) continue;
    let index=root+1;
    const fallback=incoming ? "inc-unmapped" : "exp-unmapped";
    while (index<result.length && result[index].indent>0 && result[index].id!==fallback) index++;
    result.splice(index,0,...lines.filter(r => r.id.startsWith(portfolioBudgetId("",incoming))));
  }
  return recalculateBudgetRollups(result);
}

export function portfolioFacts(lines:BudgetTableRow[], monthIndex:number):FactRow[] {
  return lines.flatMap(row => {
    const amount=row.months[monthIndex];
    return amount == null || amount===0 ? [] : [{category:row.id, name:row.label, incoming:row.id.startsWith("portfolio:in:"),
      count:0, kopecks:Math.round(amount*100), portfolio:true}];
  });
}
