// XIRR uses ACT/365 and one reporting currency. Sign variations bound the number
// of roots of the exponential polynomial, including nonstandard cash-flow series.
export type DatedCash = {day:string; amount:number; valuation?:boolean; label?:string};

export function uniqueAnnualRate(flows:DatedCash[]):number|null {
  const grouped = new Map<number,number>();
  for (const row of flows) {
    const at = Date.parse(row.day);
    if (!Number.isFinite(at) || !Number.isFinite(row.amount)) return null;
    grouped.set(at,(grouped.get(at) ?? 0)+row.amount);
  }
  const terminal = flows.filter(r=>r.valuation && r.amount===0).map(r=>r.day).sort().at(-1);
  if (terminal && flows.every(r=>r.amount<=0 && r.day<=terminal) && flows.some(r=>r.amount<0 && r.day<terminal)) return -100;
  const dates = [...grouped].filter(([,a])=>a!==0).sort(([a],[b])=>a-b);
  if (dates.length < 2 || dates[0][1]>=0) return null;
  const years = dates.map(([t])=>(t-dates[0][0])/(86400000*365));
  const amounts = dates.map(([,a])=>a);
  // Abel summation gives a cheap uniqueness certificate for ordinary investment
  // ledgers with many alternating distributions and purchases. With positive total
  // and every intermediate prefix nonpositive, NPV has no negative root and the
  // terminal-value equation decreases strictly for positive log rates. Reverse time
  // and negate the flows to obtain the symmetric certificate for a negative total.
  const total=amounts.reduce((a,b)=>a+b,0);
  let cumulative=0, prefixesNonpositive=true, suffixesNonnegative=true;
  for(let i=0;i<amounts.length-1;i++) {
    cumulative+=amounts[i];
    prefixesNonpositive &&= cumulative<=0;
    suffixesNonnegative &&= total-cumulative>=0;
  }
  const certified=(total>=0 && prefixesNonpositive) || (total<=0 && suffixesNonnegative && amounts.at(-1)!>0);
  const logMax = 700, logMin = -37; // beyond this the annual rate is indistinguishable from –100% or overflows.
  function roots(coeff:number[], depth:number):number[] | null {
    const changes:number[]=[];
    for(let i=1;i<coeff.length;i++) if (Math.sign(coeff[i])!==Math.sign(coeff[i-1])) changes.push(i);
    if (!changes.length) return [];
    // A long oscillating ledger can be numerically ill-conditioned; avoid claiming
    // a unique rate when a derivative certificate costs more than a UI calculation.
    if (depth>32) return null;
    const pivot=changes[Math.floor(changes.length/2)];
    const center=(years[pivot-1]+years[pivot])/2;
    const scale=Math.max(...coeff.map(Math.abs));
    const normalized=coeff.map(c=>c/scale);
    // Multiplying the NPV by exp(center*r) preserves its roots. Its derivative
    // has one fewer sign change; the derivative's roots bound monotone segments.
    const critical=changes.length===1 || (depth===0 && certified) ? [] : roots(normalized.map((c,i)=>c*(center-years[i])),depth+1);
    if (!critical) return null;
    const sign=(r:number) => {
      const anchor=r>=0?0:years.at(-1)!;
      let sum=0, magnitude=0;
      for(let i=0;i<normalized.length;i++){
        const term=normalized[i]*Math.exp((anchor-years[i])*r);
        sum+=term; magnitude+=Math.abs(term);
      }
      return Math.abs(sum)<=2e-14*magnitude ? 0 : Math.sign(sum);
    };
    const points=[logMin,...critical,logMax], found:number[]=[];
    for(let i=0;i<points.length;i++) {
      let lo=points[i]; const left=sign(lo);
      if (!left) found.push(lo);
      if (i===points.length-1) break;
      let hi=points[i+1];
      if(left*sign(hi)>=0) continue;
      for(let j=0;j<75;j++) {
        const mid=(lo+hi)/2, s=sign(mid);
        if (!s) {lo=hi=mid;break;}
        if (s===left) lo=mid; else hi=mid;
      }
      found.push((lo+hi)/2);
    }
    return found.sort((a,b)=>a-b);
  }
  const solutions=roots(amounts,0);
  if (solutions?.length!==1) return null;
  // If interim withdrawals require borrowing from the asset, the solution is
  // not an investor return on nonnegative capital.
  const tolerance=1e-8*Math.max(1,...amounts.map(Math.abs));
  let capital=-amounts[0];
  for (let i=1;i<amounts.length;i++) {
    capital=capital*Math.exp(solutions[0]*(years[i]-years[i-1]))-amounts[i];
    if (capital < -tolerance) return null;
  }
  const rate=Math.expm1(solutions[0])*100;
  return Number.isFinite(rate) ? rate : null;
}

export function effectivePeriodRate(annualRate: number | null, flows: DatedCash[]) {
  const totals = new Map<string, number>();
  for (const flow of flows) totals.set(flow.day, (totals.get(flow.day) ?? 0) + flow.amount);
  const from = [...totals].filter(([, value]) => value !== 0).map(([date]) => date).sort()[0];
  const through = flows.filter(flow => flow.valuation).map(flow => flow.day).sort().at(-1);
  const days = from && through ? (Date.parse(through) - Date.parse(from)) / 86_400_000 : 0;
  const rate = annualRate == null || days <= 0 ? null :
    annualRate === -100 ? -100 : Math.expm1(Math.log1p(annualRate / 100) * days / 365) * 100;
  return {days, rate};
}
