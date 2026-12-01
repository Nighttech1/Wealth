import { describe, expect, it, vi } from "vitest";
import { mockPortfolio } from "../../data/mockAssets";
import type { Balance } from "./BankBalances";
import { resolveBalances } from "./BankBalances";

function account(id:string, amount:number, asset_id:string | null = null):Balance {
  return {id,name:id,amount,asset_id,origin:"broker",account_type:null,observed_at:"2026-01-01T00:00:00Z"};
}

describe("capital from bank balances and manual valuations", () => {
  const example = mockPortfolio.categories[0]!;
  it("keeps an untouched example out until it is confirmed", () => {
    expect(resolveBalances([account("A",120)], [example]).total).toBe(120);
    expect(resolveBalances([account("A",120)], [example],[example.id]).total).toBe(120 + example.totalRub);
  });
  it("includes a matched account once even in a pending category", () => {
    const assetId = example.items[0]!.id;
    const result = resolveBalances([account("A",120,assetId),account("B",30),account("C",400,"@skip")],[example]);
    expect(result.total).toBe(150);
    expect(result.valued[0]!.items.map(i=>i.id)).toEqual([assetId]);
    expect(result.separate.map(s=>s.id)).toEqual(["B"]);
  });
  it("adds a distinct manual position and replaces the linked one", () => {
    const manual = {...example, items: example.items.slice(0,2).map(i=>({...i,enteredByOwner:true}))};
    const result = resolveBalances([account("A",120,manual.items[0]!.id),account("B",30)],[manual]);
    expect(result.pending).toHaveLength(0);
    expect(result.total).toBe(manual.items[1]!.valueRub + 150);
  });
});

import { allocationByAssetType } from "./allocationByAssetType";

it("combines cash across brokers and banks and breaks down linked portfolios once", () => {
  const [base] = mockPortfolio.categories;
  const item = base!.items[0]!;
  const manual = { ...base!, title: "Семейный портфель", items: [
    { ...item, name: "ИИС", id: "iis" }, { ...item, name: "Яхта", id: "boat", valueRub: 300, enteredByOwner:true },
  ] };
  const broker = {...account("A", 100, "iis"), asset_classes: { bonds: "80", currency: "20" }};
  const result = resolveBalances([broker, {...account("B", 30), origin:"vtb"}], [manual]);
  const groups = allocationByAssetType(result.valued, result.linked, result.separate);
  expect(Object.fromEntries(groups.map(g => [g.title, g.totalRub]))).toEqual({ Яхты:300, Облигации:80, Деньги:50 });
  expect(groups.reduce((sum, g) => sum + g.totalRub, 0)).toBe(result.total);
});

import { portfolioBook, bookAllocation, type Holding } from "./portfolioBook";

it("counts a saved copy of a connected portfolio once in the total, tables and allocation", () => {
  const template = mockPortfolio.categories[0]!;
  const mirror = {...template,id:"qa-mirror",title:"На машину"};
  const bank = {...account("broker:car",40000),name:mirror.title,
    asset_classes:{bonds:"30000",shares:"10000"},positions:[
      {instrument:"QA-B",kind:"bond",quantity:"3",price:"10000",currency:"rub"},
      {instrument:"QA-A",kind:"share",quantity:"10",price:"1000",currency:"rub"},
    ]};
  const resolved = resolveBalances([bank],[mirror]);
  const book=portfolioBook(resolved.valued,resolved.linked,resolved.separate);
  expect(resolved.total).toBe(40000);
  expect(book.map(p=>[p.title,p.totalRub])).toEqual([["На машину",40000]]);
  expect(bookAllocation(book).map(c=>[c.title,c.totalRub])).toEqual([["Облигации",30000],["Акции",10000]]);
});

it("counts only the bank balances when historical valuations have no owner confirmation", () => {
  const [template] = mockPortfolio.categories;
  const old = {...template!, id:"migrated", title:"Деньги", totalRub:900000,
    items:[{...template!.items[0]!, name:"Альфа облигации", valueRub:900000}]};
  const result = resolveBalances([account("A",8400)], [old]);
  expect(result.total).toBe(8400);
  expect(result.valued[0]!.items).toEqual([]);
});

it("keeps security and cash rows distinct and reconciles without inventing positions", () => {
  const portfolio = {...account("A", 1000), asset_classes:{bonds:"480",shares:"400",currency:"120"},
    positions:[
      {kind:"bond", instrument:"RU000TEST1234", name:"ОФЗ", ticker:"SU1234567890", quantity:"1", price:"470",currency:"rub"},
      {kind:"share", instrument:"TEST", name:"Эмитент", ticker:"TEST", quantity:"2", price:"200",currency:"rub"},
      {kind:"available_cash", instrument:"RUB", quantity:"90",price:"1",currency:"rub"},
      {kind:"currency", instrument:"RUB", quantity:"120",price:"1",currency:"rub"},
    ]};
  const book = portfolioBook([], new Map(), [portfolio]);
  const groups = bookAllocation(book);
  expect(book[0]!.items.map(i=>i.name)).toEqual(["ОФЗ · 7890","Эмитент · TEST","RUB · A"]);
  expect(groups.find(g=>g.title==="Деньги")!.items.map(i=>i.valueRub)).toEqual([90]);
  expect(groups).toHaveLength(3);
  expect(book[0]!.totalRub).toBe(1000);
  expect(groups.reduce((sum,g)=>sum+g.totalRub,0)).toBe(970);
});

import { brokerMetrics, portfolioSummary, forecastPositionIncome, holdingIncome, holdingReceipts, holdingPerformance, aggregateHoldingReturn, calendarYearPayoutReturn } from "./portfolioPerformance";
it("separates payments, revaluation and new deposits, and keeps each period's return on its own basis",()=>{
  const position={instrument:"A",ticker:"TEST",uid:"u1",kind:"share",quantity:"2",price:"55",currency:"rub",gainPercent:"10"};
  const source:Balance={...account("broker:one",130), observed_at:"2026-11-27T10:00:00Z",positions:[position],income_since:"2026-10-01",
    payouts:[{month:"2026-11",instrument_key:"u1",ticker:"",amount:3,currency:"rub"}],
    roi_since:"2026-10-01T00:00:00Z",
    roi_flows:[{at:"2026-11-07T10:00:00Z",kind:"payout",instrument_key:"u1",ticker:"",amount:3,currency:"rub"}],
    month_ends:{"2026-10":{observed_at:"2026-10-31T18:00:00Z",amount:100,positions:[{...position,price:"50",gainPercent:"0"}]}}};
  const book=portfolioBook([], new Map(), [source]);
  const col={id:"2026-11",label:"Ноя",calendarMonths:[{id:"2026-11",label:"Ноя",month:10,year:2026,monthName:"Ноябрь"}]};
  const summary=portfolioSummary(book,new Date(source.observed_at));
  expect(summary.income.get("rub")).toBe(3);
  expect(summary.change).toBe(30);
  expect(brokerMetrics(source,book[0].items,col)).toMatchObject({profit:3,profitability:13,roiBasis:"за период"});
  expect(brokerMetrics({...source,month_ends:{}},book[0].items,col)).toMatchObject({profit:3,profitability:0,roiBasis:"с первой оценки 27.11"});
});

describe("annual payouts for today's position", () => {
  const today = new Date("2026-11-28T12:00:00Z");
  const stock = {instrument:"X5", uid:"x5", ticker:"X5", kind:"share", quantity:"4", price:"200",
    averagePrice:"100", currency:"rub", annualPayouts:{asOf:"2026-11-27", amounts:{rub:"9", usd:"0.01"}}};
  const source: Balance = {...account("broker:one", 800), observed_at:today.toISOString(), positions:[stock],
    income_since:"2026-11-01", payouts:[{month:"2026-11", instrument_key:"x5", ticker:"X5", amount:147, currency:"rub"}]};
  const [book] = portfolioBook([], new Map(), [source]);
  const [holding] = book.items;
  const rates: Record<string, number> = {rub:1, usd:100};
  const rubles = (amount:number, currency:string) => {
    const rate = rates[currency.toLowerCase()];
    return rate ? amount * rate : null;
  };

  it("separates receipts from market payouts per share and uses cost rather than today's price", () => {
    expect(holdingIncome(book, book.items, "2026-11")?.get("rub")).toBe(147);
    expect(forecastPositionIncome(book, book.items, rubles, today)).toMatchObject({amount:40, yieldOnCost:10});
    const addedShares = [{...holding, quantity:"10"}];
    expect(forecastPositionIncome(book, addedShares, rubles, today)).toMatchObject({amount:100, yieldOnCost:10});
    expect(forecastPositionIncome(book, addedShares, (n,c) => rubles(n,c)! / 100, today))
      .toMatchObject({amount:1, yieldOnCost:10});
  });

  it("cost-weights subtotals and keeps a known forecast even without a reliable purchase price", () => {
    const bond = {...holding, quantity:"2", averagePrice:"200", annualPayouts:{asOf:"2026-11-26", amounts:{rub:"40"}}};
    expect(forecastPositionIncome(book, [holding, bond], rubles, today))
      .toEqual({amount:120, yieldOnCost:15, asOf:"2026-11-26"});
    expect(forecastPositionIncome(book, [{...holding, averagePrice:undefined}], rubles, today))
      .toMatchObject({amount:40, yieldOnCost:null});
    expect(forecastPositionIncome(book, [{...holding, currency:"XXX"}], rubles, today))
      .toMatchObject({amount:40, yieldOnCost:null});
  });

  it("combines signed price change, paid income and the next year's estimate on a common purchase basis", () => {
    const result = holdingPerformance(book, [holding], rubles, today);
    expect(result.basis).toBe(400);
    expect(result.price).toEqual({amount:400, percent:100});
    expect(result.actual.amount).toBe(147);
    expect(result.forecast).toEqual({amount:40, percent:10});
    expect(result.total.amount).toBe(587);
    expect(result.total.percent).toBeCloseTo(146.75);
    const afterSale = holdingPerformance(book, [{...holding, price:"80", quantity:"1"}], rubles, today);
    expect(afterSale.price).toEqual({amount:-20, percent:-20});
    expect(afterSale.actual).toEqual({amount:147, percent:147});
    expect(afterSale.forecast).toEqual({amount:10, percent:10});
    expect(afterSale.total).toEqual({amount:137, percent:137});
  });

  it("requires all components for the total but keeps verified amounts if the cost basis is unknown", () => {
    const withoutCalendar = holdingPerformance(book, [{...holding, annualPayouts:undefined}], rubles, today);
    expect(withoutCalendar.actual.amount).toBe(147);
    expect(withoutCalendar.total).toEqual({amount:null, percent:null});
    const noBasis = holdingPerformance(book, [{...holding, averagePrice:undefined, priceGain:"-30"}], rubles, today);
    expect(noBasis.total).toEqual({amount:157, percent:null});
    const noHistory = {...book, source:{...source, payouts:[], income_since:null}};
    expect(holdingPerformance(noHistory, [holding], rubles, today).actual.amount).toBeNull();
    const unknownPart = {...holding, id:"uncovered"};
    expect(holdingPerformance(book, [holding, unknownPart], rubles, today).actual.amount).toBeNull();
    const zero = holdingPerformance({...book, source:{...source, payouts:[]}}, [holding], rubles, today);
    expect(zero.actual).toEqual({amount:0, percent:0});
    expect(zero.total.amount).toBe(440);
  });

  it("shows exactly which positions support a weighted portfolio return", () => {
    const secondSource: Balance = {...source, id:"broker:second", positions:[{
      ...stock, uid:"b", currency:"usd", averagePrice:"1", price:"0.5", quantity:"2",
      annualPayouts:{asOf:"2026-11-28", amounts:{usd:"0.05"}},
    }], payouts:[]};
    const [second] = portfolioBook([], new Map(), [secondSource]);
    const uncovered = {...holding, id:"unknown", annualPayouts:undefined};
    const partial = aggregateHoldingReturn([{...book,items:[holding,uncovered]}, second], rubles, today);
    // First position: +587 on 400 RUB; second: -90 on 200 RUB.
    expect(partial).toMatchObject({amount:497, covered:2, count:3});
    expect(partial.percent).toBeCloseTo(100*497/600);
    expect(aggregateHoldingReturn([{...book, items:[uncovered]}], rubles, today))
      .toEqual({amount:null, percent:null, covered:0, count:1});
  });

  it("trusts a reconciled manual investment and withdrawal, but not an opening valuation or missing month", () => {
    const row = (period: string, fact: number, contributionFact: number, growthFact: number) =>
      ({period, granularity:"month", fact, contributionFact, growthFact, plan:0, growthPlan:0, contributionPlan:0});
    const first = row("Сен 2026", 100, 100, 0);
    const last = row("Окт 2026", 95, -10, 5);
    const profitRows = [
      {period:"Окт 2026",granularity:"month",plan:0,fact:4},
      {period:"Янв 2027",granularity:"month",plan:3,fact:0},
    ];
    let valueRows = [first, last];
    vi.stubGlobal("localStorage", {getItem: () => JSON.stringify({manual:{valueRows,profitRows}})});
    try {
      const item = {...holding, id:"manual", valueRub:95};
      const calc = () => holdingPerformance({...book,source:undefined}, [item], rubles, today);
      const receipts = holdingReceipts({...book,source:undefined}, [item], "2026-11");
      expect(receipts).toEqual([{month:"2026-10", amount:4, currency:"rub", kind:"MANUAL", instrument_key:"manual", ticker:""}]);
      expect(receipts.reduce((sum, r) => sum + Number(r.amount), 0)).toBe(calc().actual.amount);
      expect(calc().basis).toBe(90);
      expect(calc().price.amount).toBe(5);
      expect(calc().total.amount).toBe(12);
      expect(calc().total.percent).toBeCloseTo(100*12/90);
      valueRows = [{...first, contributionFact:0}, last];
      expect(calc().basis).toBeNull();
      expect(calc().total.amount).toBeNull();
      expect(calc().actual.amount).toBe(4);
      expect(calc().forecast.amount).toBe(3);
      valueRows = [{...first, period:"Авг 2026"}, last];
      expect(calc().basis).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("distinguishes a confirmed empty calendar from missing rates, missing coverage and stale data", () => {
    const emptyCalendar = {...holding, annualPayouts:{asOf:"2026-11-28", amounts:{}}};
    expect(forecastPositionIncome(book, [emptyCalendar], rubles, today)).toMatchObject({amount:0, yieldOnCost:0});
    const unknown = {amount:null, yieldOnCost:null};
    const incomplete: Holding[] = [
      {...holding, annualPayouts:undefined}, {...holding, quantity:"0"},
      {...holding, annualPayouts:{asOf:"2026-11-20", amounts:{rub:"50"}}},
      {...holding, annualPayouts:{asOf:"2026-11-29", amounts:{rub:"50"}}},
      {...holding, annualPayouts:{asOf:"2026-11-28", amounts:{xyz:"50"}}},
    ];
    for (const item of incomplete) expect(forecastPositionIncome(book, [holding, item], rubles, today)).toMatchObject(unknown);
  });
});

it("values foreign holdings without a broker RUB quote, including bond accrued interest and cash", () => {
  const source:Balance = {id:"broker:fx", name:"FX", origin:"broker", amount:1200,
    account_type:null, observed_at:"2026-11-27", asset_id:null, positions:[
      {instrument:"bond",kind:"bond",quantity:"2",price:"3",accrued:"0.5",currency:"USD"},
      {instrument:"USD",kind:"available_cash",quantity:"5",price:null,currency:null},
      {instrument:"unknown",kind:"share",quantity:"1",price:"3",currency:"ZZZ"},
    ]};
  const [book] = portfolioBook([],new Map(),[source],{RUB:1,USD:100});
  expect(book.items.map(i => i.unpriced ? null : i.valueRub)).toEqual([700,500,null]);
  expect(book.totalRub).toBe(1200);
});

it("combines only current-year receipts and upcoming payments over total portfolio value", () => {
  const today = new Date("2026-11-28T09:00:00Z");
  const rubles = (value: number, currency: string) => currency.toLowerCase() === "rub" ? value : null;
  const source: Balance = {
    id:"broker:test", name:"Test", origin:"broker", amount:1000, observed_at:today.toISOString(),
    asset_id:null, account_type:null, income_since:"2025-01-01",
    payouts:[
      {month:"2025-12", amount:500, currency:"rub", instrument_key:null, ticker:""},
      {month:"2026-10", amount:40, currency:"rub", instrument_key:null, ticker:""},
    ],
    positions:[{
      instrument:"bond", kind:"bond", quantity:"10", price:"100", currency:"rub",
      annualPayouts:{asOf:"2026-11-28", amounts:{rub:"100"}, calendarYear:{complete:true, payments:[
        {day:"2026-11-01", amounts:{rub:"20"}},
        {day:"2026-12-15", amounts:{rub:"6"}},
        {day:"2027-01-01", amounts:{rub:"20"}},
      ]}},
    }],
  };
  const [first] = portfolioBook([], new Map(), [source], {RUB:1});
  const second = {...first, totalRub:3000, source:{...source, payouts:[], positions:[]}};
  expect(calendarYearPayoutReturn([first], rubles, today)).toMatchObject({amount:100, percent:10, complete:true});
  expect(calendarYearPayoutReturn([first, second], rubles, today))
    .toMatchObject({year:"2026", amount:100, received:40, expected:60, percent:2.5, complete:true});
  expect(calendarYearPayoutReturn([first], rubles, new Date("2026-12-15T12:00:00Z")))
    .toMatchObject({amount:40, percent:4, complete:false});
});
