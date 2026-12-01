import type { BudgetTableRow } from "../../data/budget2025";
import { BUDGET_MONTHS } from "../../data/budget2025";
import type { AssetDetailData } from "../../utils/assetDetailStore";
import { loadAssetDetail } from "../../utils/assetDetailStore";
import { parseMonthPeriod } from "../../utils/planFactAutomation";
import { recalculateBudgetRollups } from "../../utils/budgetRollups";
import type { BookPortfolio } from "../assets/portfolioBook";
import { budgetMonthKey, type FactRow } from "./useOperationFact";

export const portfolioBudgetId = (id:string, incoming:boolean) => "portfolio:"+(incoming ? "in:" : "out:")+id;
const moscowDay = new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Moscow", year:"numeric", month:"2-digit", day:"2-digit"});
const cents = (n:number) => Math.round(n*100)/100;
const observed = (n:number|string|null|undefined) => n == null ? null : Number(n);

function manualCash(details:(AssetDetailData|null)[], year:number, month:number) {
  const matches = (period:string) => {
    const date = parseMonthPeriod(period);
    return date?.year === year && date.month === month;
  };
  let income = 0, expense = 0, known = false;
  for (const data of details) {
    for (const row of data?.profitRows ?? []) {
      if (row.granularity !== "month" || !matches(row.period) || !Number.isFinite(row.fact)) continue;
      known = true;
      if (row.fact >= 0) income += row.fact;
      else expense -= row.fact;
    }
  }
  return known ? {income:cents(income), expense:cents(expense)} : {income:null, expense:null};
}

export function portfolioBudgetLines(book:BookPortfolio[], fiscalYear:number, today:string) {
  const lines:BudgetTableRow[]=[];
  for (const portfolio of book) {
    const source=portfolio.source;
    if (source && source.origin !== "broker") continue;
    const details=source ? [] : portfolio.items.map(item => loadAssetDetail(item.id,"fact"));
    const since = source?.roi_since && moscowDay.format(new Date(source.roi_since));
    const through = source && moscowDay.format(new Date(source.observed_at)).slice(0,7);
    const cash=BUDGET_MONTHS.map((_,i) => {
      const id=budgetMonthKey(fiscalYear,i);
      const year=Number(id.slice(0,4)), month=Number(id.slice(-2))-1;
      if (id > today) return {income:null,expense:null};
      if (!source) return manualCash(details,year,month);
      const entry=source.budget_cash?.[id];
      const covered=since && through && since<=id+"-01" && id<=through;
      const amount = (side:"income"|"expense") =>
        entry && side in entry ? observed(entry[side]) : covered ? 0 : null;
      return {income:amount("income"), expense:amount("expense")};
    });
    for (const incoming of [true,false]) {
      lines.push({id:portfolioBudgetId(portfolio.id,incoming), label:portfolio.title,kind:"line",
        indent:1,months:cash.map(c => incoming ? c.income : c.expense)});
    }
  }
  return lines;
}

export function withPortfolioLines(base:BudgetTableRow[], lines:BudgetTableRow[]) {
  // Reserved generated IDs can also appear in imported old tables. Rebuild their
  // projections from the current account sources so a card or duplicate cannot reappear.
  const result = recalculateBudgetRollups(base.filter(row => !row.id.startsWith("portfolio:")));
  for (const incoming of [true,false]) {
    const root = result.findIndex(r => r.id === (incoming ? "income" : "expenses"));
    if (root < 0) continue;
    let index=root+1;
    const fallback=incoming ? "inc-unmapped" : "exp-unmapped";
    while (index<result.length && result[index].indent>0 && result[index].id!==fallback) index++;
    result.splice(index,0,...lines.filter(r => r.id.startsWith(portfolioBudgetId("",incoming))));
  }
  return result;
}

export function portfolioFacts(lines:BudgetTableRow[], monthIndex:number):FactRow[] {
  return lines.flatMap(row => {
    const amount=row.months[monthIndex];
    return amount == null || amount===0 ? [] : [{category:row.id, name:row.label, incoming:row.id.startsWith("portfolio:in:"),
      count:0, kopecks:Math.round(amount*100), portfolio:true}];
  });
}
