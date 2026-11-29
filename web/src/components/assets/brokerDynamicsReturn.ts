import { combineReturns, periodReturn, type DynamicsColumn, type DynamicsExtras } from "../../utils/assetDynamics";
import type { Balance, MonthEnd, Position, RoiFlow } from "./BankBalances";
import type { Holding } from "./portfolioBook";

const monthFormatter = new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Moscow", year:"numeric", month:"2-digit"});
const dayFormatter = new Intl.DateTimeFormat("ru-RU", {timeZone:"Europe/Moscow", day:"2-digit", month:"2-digit"});
const id = (p: Position) => p.uid || p.figi || p.instrument;
const numeric = (n: string | number | null | undefined) =>
  n != null && String(n).trim() !== "" && Number.isFinite(Number(n)) ? Number(n) : null;

export function observedPositionValue(p: Position): number | null {
  const units = numeric(p.quantity), price = numeric(p.price);
  if (units === 0) return 0;
  if (units === null || (price !== null && price <= 0)) return null;
  const rub = numeric(p.valueRub);
  if (rub !== null) return rub === 0 ? null : rub;
  if (p.kind === "available_cash" && p.instrument === "RUB") return units;
  return p.currency?.toLowerCase() === "rub" && price !== null ? units * (price + Number(p.accrued ?? 0)) : null;
}

type Snapshot = {at: number; month: string; amount: number | null; positions: Position[] | null | undefined};

function observations(source: Balance): Snapshot[] {
  const snapshots: Snapshot[] = [];
  const append = (month: string, row: MonthEnd) => {
    const at = Date.parse(row.observed_at ?? "");
    if (Number.isFinite(at)) snapshots.push({at, month, amount:numeric(row.amount), positions:row.positions});
  };
  for (const [month, row] of Object.entries(source.month_starts ?? {})) append(month, row);
  for (const [month, row] of Object.entries(source.month_ends ?? {})) append(month, row);
  const at = Date.parse(source.observed_at);
  if (Number.isFinite(at)) snapshots.push({at, month:monthFormatter.format(at), amount:numeric(source.amount), positions:source.positions});
  return snapshots.sort((a,b) => a.at-b.at);
}

/** Legacy snapshots sometimes stored the FIGI/UID in the untyped instrument field. */
export function positionInSnapshot(current:Position, rows:Position[], universe:Position[]) {
  const sameClass = rows.filter(p => !p.kind || !current.kind || p.kind === current.kind);
  const ids = [current.uid,current.figi].filter(Boolean);
  const exact = sameClass.filter(p => !(p.uid && current.uid && p.uid !== current.uid)
    && !(p.figi && current.figi && p.figi !== current.figi)).filter(p => ids.some(id => id === p.uid || id === p.figi || id === p.instrument)
    || (!!current.instrument && (current.instrument === p.uid || current.instrument === p.figi)));
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const symbol = current.ticker || current.instrument;
  if (!symbol || universe.filter(p => (p.ticker || p.instrument) === symbol).length !== 1) return undefined;
  const candidates = sameClass.filter(p => (!p.uid || !current.uid || p.uid === current.uid)
    && (!p.figi || !current.figi || p.figi === current.figi) && (p.ticker === symbol || p.instrument === symbol));
  return candidates.length === 1 ? candidates[0] : undefined;
}

function matchesFlow(row: RoiFlow, selected: Position[], current: Position[]) {
  if (row.instrument_key) return selected.some(p => row.instrument_key === p.uid || row.instrument_key === p.figi);
  return !!row.ticker && current.filter(p => p.ticker === row.ticker).length === 1 && selected.some(p => p.ticker === row.ticker);
}

function rubAmount(row: RoiFlow) {
  return numeric(row.amount_rub) ?? (row.currency?.toLowerCase() === "rub" ? numeric(row.amount) : null);
}

type TimedFlow = RoiFlow & {time:number};
type PeriodWindow = {closing?:Snapshot; previous?:Snapshot; first?:Snapshot; startAt:number};
type AccountHistory = {
  points:Snapshot[]; flows:TimedFlow[]; byInstrument:Map<string,TimedFlow[]>;
  positionStarts:Map<string,Snapshot[]>; unassignedTransfer:boolean; windows:Map<string,PeriodWindow>;
};
const histories = new WeakMap<Balance, AccountHistory>();

function accountHistory(source:Balance): AccountHistory {
  const cached = histories.get(source);
  if (cached) return cached;
  const flows = (source.roi_flows ?? []).map(row => ({...row,time:Date.parse(row.at)}))
    .filter(row => Number.isFinite(row.time)).sort((a,b) => a.time-b.time);
  const byInstrument = new Map<string,TimedFlow[]>();
  for (const row of flows) {
    const id = row.instrument_key ? "id:"+row.instrument_key : "ticker:"+row.ticker;
    const list = byInstrument.get(id);
    if (list) list.push(row); else byInstrument.set(id,[row]);
  }
  const positionStarts = new Map<string,Snapshot[]>();
  const current = source.positions ?? [];
  for (const [month, rows] of Object.entries(source.position_starts ?? {})) {
    for (const row of rows) {
      const when = Date.parse(row.observed_at);
      if (!Number.isFinite(when)) continue;
      // A legacy ticker may refer to several contemporary instruments. Only
      // attach dates when exactly one of today's positions owns the observation.
      const owners = current.filter(p => positionInSnapshot(p,[row],current));
      const ownerId = owners.length === 1 && id(owners[0]);
      if (!ownerId) continue;
      const snap = {at:when,month,amount:null,positions:[row]};
      const list = positionStarts.get(ownerId);
      if (list) list.push(snap); else positionStarts.set(ownerId,[snap]);
    }
  }
  const history = {points:observations(source), flows, byInstrument, positionStarts,
    unassignedTransfer:flows.some(f => f.kind === "transfer" && !f.instrument_key && !f.ticker), windows:new Map()};
  histories.set(source,history);
  return history;
}

function periodWindow(history: AccountHistory, months:string[]):PeriodWindow {
  const key = months[0]+"/"+months.at(-1);
  const cached = history.windows.get(key);
  if (cached) return cached;
  const startAt = Date.parse(months[0] + "-01T00:00:00+03:00");
  const prior = monthFormatter.format(startAt-1);
  const inPeriod = history.points.filter(p => p.month >= months[0] && p.month <= months[months.length-1]);
  const window = {closing:inPeriod.at(-1), first:inPeriod[0], previous:history.points.filter(p => p.month === prior).at(-1),startAt};
  history.windows.set(key,window);
  return window;
}

function afterIndex(flows: TimedFlow[], time:number) {
  let lo=0, hi=flows.length;
  while (lo<hi) {
    const mid = Math.floor((lo+hi)/2);
    if (flows[mid].time<=time) lo=mid+1; else hi=mid;
  }
  return lo;
}

function initiallyPurchased(p:Position, current:Position[], history:AccountHistory, start:number, end:number) {
  if (p.kind === "available_cash") return false;
  const ids = [p.uid, p.figi].filter(Boolean).map(id => "id:"+id);
  if (p.ticker && current.filter(q=>q.ticker === p.ticker).length === 1) ids.push("ticker:"+p.ticker);
  const lists = ids.map(id=>history.byInstrument.get(id)).filter((list):list is TimedFlow[]=>!!list);
  return lists.length>0 && lists.every(list=>list[0].time>=start) &&
    lists.flat().filter(row=>row.time<=end && ["buy","sell","transfer","payout"].includes(row.kind))
      .sort((a,b)=>a.time-b.time)[0]?.kind === "buy";
}

export function brokerDynamicsReturn(source: Balance, items: Holding[], col: DynamicsColumn, entire: boolean): DynamicsExtras {
  const missing = {profit:null, profitability:null};
  const months = col.calendarMonths.map(m => m.id);
  if (!months.length) return missing;
  const history = accountHistory(source);
  const {closing, previous, first, startAt} = periodWindow(history,months);
  if (!closing) return missing;
  if (source.origin !== "broker") {
    return source.origin === "vtb" || source.origin === "tbank"
      ? periodReturn(null, 0, closing.amount ?? 0, "курс RUB в рублях") : missing;
  }
  const current = source.positions ?? [];
  const ids = new Set(items.map(i => i.id));
  const selected = current.filter(p => ids.has(source.id + "/" + id(p)));
  if (!entire && (selected.length !== ids.size || !selected.length)) return missing;
  if (!entire && selected.length > 1) {
    const parts = items.map(item => brokerDynamicsReturn(source,[item],col,false));
    const aggregate = combineReturns(parts);
    const labels = [...new Set(parts.filter(p => p.profitability != null).map(p => p.roiBasis))];
    if (aggregate.profitability != null && parts.every(p => p.profitability != null)) {
      aggregate.roiBasis = labels.length === 1 ? labels[0] : "по доступным датам позиций";
    }
    return aggregate;
  }
  const measuredPosition = entire ? undefined : selected[0];
  const positionAt = (snapshot:Snapshot) => measuredPosition && positionInSnapshot(measuredPosition,snapshot.positions ?? [],current);
  const openingValue = (snapshot:Snapshot) => {
    if (!measuredPosition) return snapshot.amount;
    const position = positionAt(snapshot);
    return position && observedPositionValue(position);
  };
  let opening = previous ?? first!;
  const full = source.roi_complete === true;
  const since = Date.parse(source.roi_since ?? "");
  let fromZero = false;
  if ((!previous || openingValue(previous) == null) && full && Number.isFinite(since) && source.roi_flows) {
    // Only establish zero from inception or a security's first confirmed purchase.
    const boughtInPeriod = !entire && !history.unassignedTransfer &&
      selected.every(p => initiallyPurchased(p,current,history,startAt,closing.at));
    if ((entire && since >= startAt && since <= closing.at) || boughtInPeriod) {
      fromZero = true;
      opening = {...opening, at: Math.max(startAt - 1, since - 1), positions:[], amount:0};
    }
  }
  const hasPrior = previous && openingValue(previous) != null;
  const firstMeasured = !hasPrior && !fromZero;
  if (firstMeasured && measuredPosition) {
    const earliest = Math.max(startAt, !full && Number.isFinite(since) ? since : startAt);
    const extra = history.positionStarts.get(id(measuredPosition) ?? "") ?? [];
    const candidates = [...history.points, ...extra].filter(p => p.at >= earliest && p.at <= closing.at && (openingValue(p) ?? 0) > 0);
    if (!candidates.length) return missing;
    opening = candidates.reduce((first,p) => p.at < first.at ? p : first);
  }
  let basisLabel = firstMeasured ? "с первой оценки " + dayFormatter.format(opening.at) : fromZero ? "с открытия позиции" : "за период";
  const subsetValue = (point:Snapshot, flows:RoiFlow[], openingSide:boolean) => {
    if (entire) {
      if (point.amount === 0 && point.positions?.some(p => (observedPositionValue(p) ?? 0) > 0)) return null;
      return point.amount;
    }
    if (!point.positions) return null;
    let value = 0;
    for (const p of selected) {
      const position = positionInSnapshot(p,point.positions,current);
      if (!position && (openingSide && fromZero ||
        flows.some(f => f.kind === (openingSide ? "buy" : "sell") && matchesFlow(f,[p],current)))) continue;
      if (!position) return null;
      const rub = observedPositionValue(position);
      if (rub === null) return null;
      value += rub;
    }
    return value;
  };
  const flows = history.flows.slice(afterIndex(history.flows, opening.at), afterIndex(history.flows, closing.at));
  const begin = subsetValue(opening, flows, true), end = subsetValue(closing, flows, false);
  if (begin === null || end === null || begin < 0) return missing;
  if (opening.at === closing.at) {
    return periodReturn(null, 0, begin, basisLabel);
  }
  if (!source.roi_flows || !Number.isFinite(since) || (!full && since > opening.at)) return missing;
  let additions = 0, reductions = 0, income = 0;
  let unattributed = false;
  const cash = !entire && selected.some(p => p.kind === "available_cash");
  if (cash) {
    if (selected.some(p => p.kind !== "available_cash")) return missing;
    for (const p of selected) {
      const code = p.instrument?.toLowerCase();
      if (!code) return missing;
      let change = 0;
      for (const row of flows) {
        let delta = 0;
        if (row.currency?.toLowerCase() === code) {
          const units = numeric(row.amount);
          if (units === null) return missing;
          delta += units;
        }
        if (row.fx_unit?.toLowerCase() === code) {
          const units = numeric(row.fx_quantity);
          if (units === null) return missing;
          delta += units;
        }
        if (!delta) continue;
        const rub = rubAmount(row);
        if (rub === null) return missing;
        change += delta;
        if (delta > 0) additions += Math.abs(rub); else reductions += Math.abs(rub);
      }
      const qty = (snap:Snapshot) => numeric(positionInSnapshot(p,snap.positions ?? [],current)?.quantity);
      const initial = qty(opening), final = qty(closing);
      if (initial === null || final === null || Math.abs(final-initial-change) > 1e-6) return missing;
    }
  } else {
    for (const row of flows) {
      if (row.kind === "transfer" || row.kind === "cash_transfer") {
        if (entire || matchesFlow(row,selected,current)) return missing;
        if (!row.instrument_key && !row.ticker) {
          // A transfer without a security identifier cannot be assigned. If the
          // holding quantity changed we cannot isolate its change in market value.
          if (!fromZero && measuredPosition && numeric(positionAt(opening)?.quantity) !== numeric(positionAt(closing)?.quantity)) return missing;
          unattributed = true;
        }
        continue;
      }
      if (entire && row.kind !== "deposit" && row.kind !== "withdrawal") continue;
      if (!entire && !["buy","sell","payout","fee"].includes(row.kind)) continue;
      if (!entire && !row.instrument_key && !row.ticker) {
        if ((row.kind === "buy" || row.kind === "sell") && measuredPosition
            && numeric(positionAt(opening)?.quantity) !== numeric(positionAt(closing)?.quantity)) return missing;
        unattributed = true;
        continue;
      }
      if (!entire && !matchesFlow(row,selected,current)) continue;
      const amount = rubAmount(row);
      if (amount === null) return missing;
      if (row.kind === "deposit" || row.kind === "buy") additions += Math.abs(amount);
      else if (row.kind === "withdrawal" || row.kind === "sell") reductions += Math.abs(amount);
      else income += amount;
    }
  }
  if (unattributed) basisLabel += " · без нераспределённых операций счёта";
  return periodReturn(null, end-begin-additions+reductions+income, begin+additions, basisLabel);
}
