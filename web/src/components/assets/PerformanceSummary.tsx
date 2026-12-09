import { useMemo, useState, useId } from "react";
import { useValuation } from "../../context/ValuationContext";
import { annualPercent, actualPositionReturns } from "./annualInvestmentReturn";
import { performanceLabels } from "./performanceLabels";
import { calendarYearPayoutReturn } from "./portfolioPerformance";
import type { BookPortfolio } from "./portfolioBook";
import { XirrDialog } from "./XirrDialog";
import { effectivePeriodRate } from "./periodResultRates";
import { ReturnCoverageDialog } from "./ReturnCoverageDialog";
import { brokerLifetimeResult, calculatePortfolioPeriod, consolidateAccounts, type PortfolioPeriodResult, type ResultPeriod } from "./periodResult";

type Metric = keyof typeof performanceLabels;
const overviewMetrics: Metric[] = ["total","netDeposits","median","annual","costs","weighted"];
const portfolioMetrics: Metric[] = ["total","netDeposits","annual","costs"];
const dateLabel = (day: string) => day.slice(0,10).split("-").reverse().join(".");
const periodNames = {ytd:"с 1 января", month:"за месяц", all:"за всё время"};

export function PerformanceSummary({ portfolios, reports, period, overview=false }: {
  portfolios: BookPortfolio[];
  reports: PortfolioPeriodResult[];
  period: ResultPeriod;
  overview?: boolean;
}) {
  const fx = useValuation();
  const returns = useMemo(()=>overview ? actualPositionReturns(portfolios,reports) : undefined,[overview,portfolios,reports]);
  const [open, setOpen] = useState<Metric|null>(null);
  const [percent, setPercent] = useState(false);
  const tip = useId();
  const money = useMemo(()=>new Intl.NumberFormat("ru-RU",{style:"currency",currency:fx.currency,
    minimumFractionDigits:0,maximumFractionDigits:2}),[fx.currency]);
  const show = (value: number|null|undefined, sign=false) => value==null ? "Нет данных" :
    (sign && Math.round(value*100)>0 ? "+" : "")+money.format(Math.abs(value)<0.005 ? 0 : value);
  const annual = calendarYearPayoutReturn(portfolios,fx.convert,new Date(),fx.currency);
  const fact = reports.length===1 ? reports[0].account : consolidateAccounts(reports);
  const positions = reports.flatMap(r=>r.positions);
  const available = positions.filter(p=>p.amount!=null);
  const known = available.reduce((sum,p)=>sum+p.amount!,0);
  const from = reports.map(r=>r.start).filter(Boolean).sort()[0];
  const to = reports.map(r=>r.end).filter(Boolean).sort().at(-1);
  const periodText = from && to ? dateLabel(from)+" – "+dateLabel(to) : periodNames[period];
  const factsTotal = fact.amount ?? (available.length ? known : null);
  const [coverageOpen,setCoverageOpen]=useState(false);
  const monthKey=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Moscow"}).format(new Date()).slice(0,7);
  const monthReports=useMemo(()=>returns?portfolios.filter(p=>p.source?.origin==="broker")
    .map(p=>calculatePortfolioPeriod(p,"month",fx.currency)):[],[portfolios,fx.currency,monthKey,returns]);
  const monthAccount=consolidateAccounts(monthReports);
  const monthName=new Intl.DateTimeFormat("ru-RU",{month:"long",timeZone:"Europe/Moscow"}).format(new Date());
  const monthSummary=monthAccount.amount!=null
    ? "Все брокерские счета ("+monthReports.length+") за "+monthName+" · "+show(monthAccount.amount,true)
    : "Полный результат брокерских счетов за "+monthName+" пока недоступен.";
  const lifetime=useMemo(()=>returns?brokerLifetimeResult(portfolios,fx.currency):null,[portfolios,fx.currency,returns]);
  const lifetimeText=lifetime ? "С открытия брокерских счетов ("+monthReports.length+"), "+dateLabel(lifetime.periodStart)+
    " — "+dateLabel(lifetime.asOf)+" · "+show(lifetime.amount,true)+
    (lifetime.annualRate==null?"":" · "+annualPercent(lifetime.annualRate)+" годовых") : null;
  const selectedBrokers=period==="all"?lifetime:consolidateAccounts(reports.filter((_,i)=>portfolios[i]?.source?.origin==="broker"));
  const scoped=!!returns && fact.annualRate==null && selectedBrokers?.annualRate!=null;
  const annualFact=scoped?selectedBrokers!:fact;
  const [xirrOpen,setXirrOpen]=useState(false);
  const effective = effectivePeriodRate(annualFact.annualRate, annualFact.investorFlows);
  const xirrScope = scoped ? "Все учтённые брокерские счета" :
    portfolios.length===1 ? portfolios[0].title : "Все учтённые активы";
  const netDeposits = fact.deposits != null && fact.withdrawals != null ? fact.deposits - fact.withdrawals : null;
  const costs = fact.fees != null && fact.taxes != null ? fact.fees + fact.taxes : null;
  const payout = (value: number|null) => value == null ? "—" : percent
    ? annualPercent(annual.basis > 0 && annual.basisComplete ? 100 * value / annual.basis : null)
    : show(value);
  const values: Record<Metric,string> = {
    total: show(factsTotal,true), annual: [payout(annual.received), payout(annual.expected)].join(" / "), netDeposits:show(netDeposits,true), costs:show(costs),
    median:annualPercent(returns?.median ?? null), weighted:annualPercent(annualFact.annualRate)
  };
  const incomplete = !annual.complete ? " · неполные данные" : "";
  const details: Record<Metric,string> = {
    total: fact.amount==null && available.length ? `По ${available.length} из ${positions.length} позиций` : fact.amount==null ? fact.reason : periodText,
    annual: (percent ? "% от текущей стоимости" : annual.year+" г. · нажми для %")+incomplete,
    netDeposits: netDeposits == null ? fact.reason : periodText,
    costs: costs == null ? fact.reason : periodText,
    median: returns ? `${returns.covered}/${returns.eligible} позиций`+
      (returns.pricedCoverage==null ? "" : " · "+annualPercent(returns.pricedCoverage)+(returns.pricedCount<returns.eligible?" известной стоимости":" стоимости"))+" · XIRR в "+fx.currency : "",
    weighted: annualFact.annualRate==null ? "Недостаточно данных для ставки за выбранный период" : (scoped?"Брокерские счета · ":"")+(effective.rate==null?"":annualPercent(effective.rate)+" за "+effective.days+" дн.")
  };
  return <div className="wealth-performance-wrap">
    <dl className="wealth-performance">
      {(returns ? overviewMetrics : portfolioMetrics).map(key=>{
        const {icon:Icon,name,formula} = performanceLabels[key];
        const isPayout = key==="annual";
        const isCoverage=key==="median" && !!returns;
        return <div data-metric={key} key={key}>
          <dt><button type="button" className="wealth-labelled-metric" aria-haspopup={isCoverage || key==="weighted"?"dialog":undefined} aria-pressed={isPayout ? percent : undefined} aria-expanded={isPayout ? undefined : isCoverage?coverageOpen:open===key}
            aria-controls={open===key ? tip : undefined} onClick={()=>{
              if (isPayout) {
                setOpen(null);
                setPercent(previous=>!previous);
              } else if (isCoverage) setCoverageOpen(true);
              else if (key==="weighted") setXirrOpen(true);
              else setOpen(open===key ? null : key);
            }}
            onKeyDown={e=>{if (e.key==="Escape") setOpen(null);}}><Icon aria-hidden/><span>{name}</span></button></dt>
          <dd data-testid={key==="median" || key==="weighted" ? "annual-"+key : undefined}
            data-priced={key==="median"?returns?.pricedCount:undefined} data-priced-share={key==="median"?returns?.pricedCoverage?.toFixed(2):undefined}
            data-month-accounts={key==="median" && monthAccount.amount!=null?monthReports.length:undefined}
            data-covered={key==="median" ? returns?.covered : undefined}
            data-eligible={key==="median" ? returns?.eligible : undefined}>{key==="weighted" ? <button type="button" aria-haspopup="dialog" aria-label={"Расчёт XIRR, "+values[key]}
            className="rounded underline decoration-cyan-500/60 underline-offset-2 focus-visible:outline-cyan-300"
            onClick={()=>setXirrOpen(true)}>{values[key]}</button> : values[key]}</dd>
          <dd className="wealth-coverage">{details[key]}</dd>
          {open===key && <dd className="wealth-metric-tip" id={tip}>{formula}</dd>}
        </div>;
      })}
    </dl>
    {xirrOpen && <XirrDialog fact={annualFact} scope={xirrScope} close={()=>setXirrOpen(false)}/> }
    {coverageOpen && returns && <ReturnCoverageDialog rows={returns.rows} currency={fx.currency} reports={monthReports} accountSummary={monthSummary} lifetimeSummary={lifetimeText} close={()=>setCoverageOpen(false)}/>}
  </div>;
}
