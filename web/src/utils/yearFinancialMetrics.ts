import type { GoalHistoryRow } from "../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../types/assetPortfolio";
import { adjustedPortfolioValue } from "../types/assetPortfolio";
import { parseYearFromPeriod } from "./periodYear";

type Mode = "plan" | "fact";
const months = {month:1,quarter:3,half_year:6,year:12};
const monthNames=["янв","фев","мар","апр","май","июн","июл","авг","сен","окт","ноя","дек"];

function firstMonth(row:PortfolioValueRow) {
  const year=parseYearFromPeriod(row.period);
  if(year===null) return null;
  const name=row.period.toLowerCase();
  const month=monthNames.findIndex(m=>name.startsWith(m));
  if(row.granularity==="month") return month<0?null:year*12+month;
  if(row.granularity==="year") return year*12;
  const match=name.match(/[qh]([1-4])/);
  return match?year*12+(Number(match[1])-1)*months[row.granularity]:null;
}

function valuedPeriods(rows:PortfolioValueRow[], mode:Mode) {
  const observed=(row:PortfolioValueRow)=>mode==="fact" ? Boolean(row.fact || row.growthFact || row.contributionFact) :
    Boolean(row.plan || row.growthPlan || row.contributionPlan);
  const first=rows.findIndex(observed);
  if(first<0) return [];
  let last=rows.length-1;
  while(last>first && !observed(rows[last]!)) last--;
  return rows.slice(first,last+1);
}

function ledger(rows:PortfolioValueRow[], profits:GoalHistoryRow[], mode:Mode) {
  const first=rows[0];
  if(!first) return [];
  const opening=adjustedPortfolioValue(first,mode);
  const start=firstMonth(first);
  let elapsed=0;
  return [{years:0,amount:-opening},...rows.map((row,i)=>{
    const current=firstMonth(row);
    elapsed=(current!==null && start!==null?current-start:elapsed)+months[row.granularity];
    const income=profits.find(p=>p.period===row.period && p.granularity===row.granularity)?.[mode]??0;
    const contribution=mode==="fact"?row.contributionFact:row.contributionPlan;
    return {years:elapsed/12,amount:income-contribution+(i===rows.length-1?row[mode]:0)};
  })];
}
function rounded(value:number) {
  const result=Math.round(value*100)/100;
  return Object.is(result,-0)?0:result;
}
const pv=(flows:ReturnType<typeof ledger>,rate:number)=>flows.reduce((v,f)=>v+f.amount/Math.pow(1+rate,f.years),0);

export function computeNpv(rows:PortfolioValueRow[],profits:GoalHistoryRow[],inflation:number,mode:Mode) {
  const valued=valuedPeriods(rows,mode);
  return !valued.length || inflation<=-100?NaN:rounded(pv(ledger(valued,profits,mode),inflation/100));
}
export function computeCumulativeNpvToIndex(rows:PortfolioValueRow[],profits:GoalHistoryRow[],inflation:number,mode:Mode,i:number) {
  return computeNpv(rows.slice(0,i+1),profits,inflation,mode);
}
export function computeIrr(rows:PortfolioValueRow[],profits:GoalHistoryRow[],mode:Mode) {
  rows=valuedPeriods(rows,mode);
  const flows=ledger(rows,profits,mode);
  const nonzero=flows.filter(f=>f.amount!==0);
  let changes=0;
  for(let i=1;i<nonzero.length;i++) if(Math.sign(nonzero[i]!.amount)!==Math.sign(nonzero[i-1]!.amount)) changes++;
  if(changes!==1 || nonzero[0]!.amount>=0) return NaN;
  let low=-0.999999999, high=1;
  while(pv(flows,high)>0 && high<1e12) high*=2;
  if(pv(flows,high)>0 || pv(flows,low)<0) return NaN;
  for(let i=0;i<120;i++) {
    const mid=(low+high)/2;
    if(pv(flows,mid)>0) low=mid; else high=mid;
  }
  return rounded((low+high)*50);
}
export function computeDiscountedPaybackYears(rows:PortfolioValueRow[],profits:GoalHistoryRow[],inflation:number,mode:Mode):number|null {
  rows=valuedPeriods(rows,mode);
  const flows=ledger(rows,profits,mode);
  if(!flows.length || inflation<=-100) return null;
  let net=flows[0]!.amount;
  const last=rows.at(-1)!;
  let invested=net<0;
  for(let i=1;i<flows.length;i++) {
    const f=flows[i]!;
    net+=(f.amount-(i===flows.length-1?last[mode]:0))/Math.pow(1+inflation/100,f.years);
    if(invested && net>=0) return rounded(f.years);
    invested ||= net<0;
  }
  return null;
}
export function computeMoic(rows:PortfolioValueRow[],profits:GoalHistoryRow[],mode:Mode) {
  rows=valuedPeriods(rows,mode);
  if(!rows.length) return NaN;
  let invested=adjustedPortfolioValue(rows[0]!,mode), returned=rows.at(-1)![mode];
  for(const r of rows) {
    const c=mode==="fact"?r.contributionFact:r.contributionPlan;
    invested+=Math.max(0,c); returned+=Math.max(0,-c)+(profits.find(p=>p.period===r.period && p.granularity===r.granularity)?.[mode]??0);
  }
  return invested>0?rounded(returned/invested):NaN;
}
export function computeCagr(rows:PortfolioValueRow[],mode:Mode) {
  rows=valuedPeriods(rows,mode);
  if(!rows.length || rows.some(r=>(mode==="fact"?r.contributionFact:r.contributionPlan)!==0)) return NaN;
  const flows=ledger(rows,[],mode), base=-flows[0]!.amount, end=rows.at(-1)![mode];
  return base>0 && end>=0?rounded((Math.pow(end/base,1/flows.at(-1)!.years)-1)*100):NaN;
}

/** Годы, по которым есть хоть какие-то данные в таблицах актива */
export function getYearsWithAssetData(
  valueRows: PortfolioValueRow[],
  profitRows: GoalHistoryRow[],
): number[] {
  const years = new Set<number>();

  for (const row of valueRows) {
    const year = parseYearFromPeriod(row.period);
    if (year === null) continue;
    const hasData =
      row.plan !== 0 ||
      row.fact !== 0 ||
      row.growthPlan !== 0 ||
      row.growthFact !== 0 ||
      row.contributionPlan !== 0 ||
      row.contributionFact !== 0;
    if (hasData) years.add(year);
  }

  for (const row of profitRows) {
    const year = parseYearFromPeriod(row.period);
    if (year === null) continue;
    if (row.plan !== 0 || row.fact !== 0) years.add(year);
  }

  return [...years].sort((a, b) => a - b);
}
