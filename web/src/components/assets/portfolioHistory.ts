import type { Balance } from "./BankBalances";

export type HistoryRange = "month" | "quarter" | "year" | "all";
export type HistoryMetric = "total" | "assets" | "payouts";
export type HistoryPoint = { day:string; timestamp:number; total:number|null; assets:number|null; payouts:number|null };
const dateOf = (timestamp:number) => new Date(timestamp).toISOString().slice(0,10);
const dayMs = 86_400_000;

function convert(source: Balance, value: number | string | null, day: string, from: string, to: string) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  if (from === to || Number(value) === 0) return Number(value);
  const rates = source.fx_by_day?.[day];
  const base = from === "RUB" ? 1 : Number(rates?.[from]);
  const target = to === "RUB" ? 1 : Number(rates?.[to]);
  return base > 0 && target > 0 ? Number(value) * base / target : null;
}

export function portfolioHistory(sources: Balance[], currency: string, range: HistoryRange) {
  const firstByAccount = sources.map(source => Object.keys(source.value_history ?? {}).sort()[0]);
  if (!sources.length || firstByAccount.some(day=>!day)) return {start:"",points:[]};
  const days = [...new Set(sources.flatMap(source=>Object.keys(source.value_history ?? {})))].sort();
  const end = days.at(-1)!;
  const first = [...firstByAccount].sort().at(-1)!;
  const duration = {month:30, quarter:90, year:365, all:Infinity}[range];
  const start = range === "all" ? first : [first, dateOf(Date.parse(end)-(duration-1)*dayMs)].sort().at(-1)!;
  const receipts = sources.map(source => {
    const entries = (source.payouts ?? []).filter(p => !/TAX|STAMP_DUTY/.test(p.kind ?? ""));
    const undated = entries.some(p => !p.day && p.month >= start.slice(0,7) && p.month <= end.slice(0,7));
    return {
      entries: entries.filter(p => p.day && p.day >= start).sort((a,b)=>a.day!.localeCompare(b.day!)),
      covered: !undated && !!source.income_since &&
        (!!source.roi_complete || source.income_since.slice(0,10) <= start),
      offset:0, amount:0 as number|null,
    };
  });
  const monthly = new Map<string,HistoryPoint>();
  const points:HistoryPoint[] = [];
  for (const day of days.filter(d=>d>=start)) {
    let assets:number|null = 0, payouts:number|null = 0;
    for (const [i,source] of sources.entries()) {
      const value = convert(source, source.value_history?.[day] ?? null, day, "RUB", currency);
      assets = assets == null || value == null ? null : assets + value;
      const ledger = receipts[i];
      while (ledger.offset < ledger.entries.length && ledger.entries[ledger.offset].day! <= day) {
        const payment = ledger.entries[ledger.offset++];
        const amount = payment.currency ? convert(source,payment.amount,payment.day!,payment.currency.toUpperCase(),currency) : null;
        ledger.amount = ledger.amount == null || amount == null ? null : ledger.amount + amount;
      }
      payouts = payouts == null || !ledger.covered || ledger.amount == null || !source.value_history ||
        !Object.hasOwn(source.value_history,day) ? null : payouts + ledger.amount;
    }
    const point = {day,timestamp:Date.parse(day),assets,payouts,total:assets==null || payouts==null ? null : assets+payouts};
    if (range === "all") {
      // Take the latest common date in the month. Keep an explicit gap if there is no common mark.
      const month = day.slice(0,7);
      if (sources.every(source=>Object.hasOwn(source.value_history!,day)) || !monthly.has(month)) monthly.set(month,point);
    } else points.push(point);
  }
  return {start,points:range==="all" ? [...monthly.values()] : points};
}
