import {expect,it} from "vitest";
import {budgetActualRows} from "./bankFactLines";
import type {BudgetTableRow} from "../../data/budget2025";
import type {FactRow} from "./useOperationFact";

it("reconciles nested categories and ignores plan amounts and portfolio valuations in actual cash flow",()=>{
  const row=(id:string,indent:number,kind:BudgetTableRow["kind"]):BudgetTableRow => ({
    id, indent, kind, label:id, months:[45000,45000],
  });
  const layout=[row("budget:balance",0,"line"),row("income",0,"section"),row("pay",1,"line"),
    row("portfolio:in:test",1,"line"),row("expenses",0,"section"),row("home",1,"group"),row("food",2,"line")];
  const record=(category:string,incoming:boolean,kopecks:number):FactRow=>({category,incoming,kopecks,count:1,name:category});
  const facts={"2026-11":[record("pay",true,22005),record("home",false,2000),record("food",false,5004)]};
  const actual=budgetActualRows(layout,["2026-11","2026-12"],facts,"2026-11");
  expect(actual.map(r=>r.months[0])).toEqual([150.01,220.05,220.05,null,70.04,70.04,50.04]);
  expect(actual.every(r=>r.months[1]===null)).toBe(true);
});
