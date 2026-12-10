import { portfolioBook, bookAllocation } from "./assets/portfolioBook";
import { resolveBalances, useBalances } from "./assets/BankBalances";
import { AccountsOverview } from "./assets/AccountsOverview";
import { useMemo, useState } from "react";
import { useValuation } from "../context/ValuationContext";
import { usePortfolio } from "../context/PortfolioContext";
import { PortfolioHistoryChart } from "./assets/PortfolioHistoryChart";
import { AssetAllocationCard } from "./AssetAllocationCard";
import { AssetCategoryCard } from "./AssetCategoryCard";
import { AssetDynamicsTable } from "./assets/AssetDynamicsTable";
import { ASSETS_SNAPSHOT_STORAGE_KEY } from "../utils/assetDynamicsSnapshots";
import { AddCategoryModal } from "./assets/AddCategoryModal";
import { calculatePortfolioPeriod, type ResultPeriod } from "./assets/periodResult";
import { DashboardHeader } from "./DashboardHeader";
import { EmptyState } from "./EmptyState";
import { GreenFab } from "./ui/GreenFab";
import { ScenarioOverlayBanner } from "./scenarios/ScenarioOverlayBanner";

interface AssetsDashboardProps {
  showEmpty?: boolean;
}

export function AssetsDashboard({ showEmpty = false }: AssetsDashboardProps) {
  const {
    portfolio,
    syncFromSnapshotPatch,
    portfolioRevision,
  } = usePortfolio();
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const [period,setPeriod] = useState<ResultPeriod>("month");
  const currentDay = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Moscow"}).format(new Date());
  const [month,setMonth] = useState(currentDay.slice(0,7));
  const reportDay = period==="month" && month<currentDay.slice(0,7)
    ? new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).toISOString().slice(0,10) : currentDay;
  const bank=useBalances();
  const { rates, currency } = useValuation();
  const {valued,linked,total,separate,pending}=useMemo(()=>resolveBalances(bank.items,portfolio.categories,bank.confirmed),[bank.items,portfolio.categories,bank.confirmed]);
  const allocation = useMemo(() => portfolioBook(valued.filter(c=>!pending.some(p=>p.id===c.id) || c.items.length), linked, separate, rates, currency), [valued, linked, separate, pending, rates, currency]);
  const assetTypes = useMemo(() => bookAllocation(allocation), [allocation]);
  const reports = useMemo(()=>allocation.map(p=>calculatePortfolioPeriod(p,period,currency,new Date(reportDay+"T20:59:59.999Z"))),
    [allocation,period,currency,reportDay,portfolioRevision]);
  const periodControl = <div className="mb-3 flex flex-wrap items-center gap-2" aria-label="Период результата">
    <div className="inline-flex gap-0.5 rounded-lg bg-slate-950/70 p-0.5" role="group" aria-label="Период результата активов">
      {(["ytd","month","all"] as const).map((key,i)=><button type="button" key={key} aria-pressed={period===key}
        className="min-h-9 rounded-md px-2 text-xs text-slate-400 aria-pressed:bg-cyan-900/60 aria-pressed:text-cyan-200"
        onClick={()=>setPeriod(key)}>{["С 1 января","Месяц","Всё время"][i]}</button>)}
    </div>
    {period==="month" && <input type="month" aria-label="Месяц результата активов" value={month} max={currentDay.slice(0,7)}
      className="min-h-9 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs"
      onChange={e=>{if (/^\d{4}-\d{2}$/.test(e.target.value) && e.target.value<=currentDay.slice(0,7)) setMonth(e.target.value);}}/>}
  </div>;
  const isEmpty =
    showEmpty || (portfolio.netWorthRub <= 0 && portfolio.categories.length === 0 && !bank.items.length);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-10">
      {!isEmpty && <ScenarioOverlayBanner />}
      <DashboardHeader
        netWorthRub={bank.loaded ? (isEmpty ? 0 : total) : null}
        currency={portfolio.currency}
        period={period} reports={reports} periodControl={periodControl}
        sources={bank.items} refreshGoals={bank.refresh}
        categories={isEmpty ? portfolio.categories : allocation}
        performance={isEmpty ? undefined : allocation}
      />

      <AccountsOverview sources={bank.items} status={bank.status} />
      {isEmpty ? (
        <div className="mt-6">
          <EmptyState onAdd={() => setCategoryModalOpen(true)} />
        </div>
      ) : (
        <>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold tracking-tight">Активы и пассивы</h2>
            <GreenFab variant="pill" label="Добавить портфель" onClick={() => setCategoryModalOpen(true)} />
          </div>
          <div className="mt-4 grid min-w-0 gap-4">
            <AssetAllocationCard portfolios={allocation} categories={assetTypes} netWorthRub={total} />
            {allocation.some(p=>p.source?.origin==="broker") && <PortfolioHistoryChart portfolios={allocation} />}
            <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">{allocation.map((p,i)=><AssetCategoryCard key={p.id} category={p} result={reports[i]} period={period} />)}</div>
          </div>

          <div className="mt-12">
            <AssetDynamicsTable showAssistant={false} portfolioTree
              categories={allocation}
              onSnapshotsApplied={syncFromSnapshotPatch}
              portfolioRevision={portfolioRevision}
              snapshotStorageKey={ASSETS_SNAPSHOT_STORAGE_KEY}
            />
          </div>
        </>
      )}

      <AddCategoryModal open={categoryModalOpen} onClose={() => setCategoryModalOpen(false)} />
    </main>
  );
}
