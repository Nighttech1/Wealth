import { expect, it } from "vitest";
import type { BudgetTableRow } from "../data/budget2025";
import { applyCatalog, type BudgetCategory } from "./budgetCatalog";

const row = (id:string,label:string,indent:number,kind:BudgetTableRow["kind"]):BudgetTableRow => ({
  id,label,indent,kind,months:Array(12).fill(null),
});
it("restores a child once under its saved parent, including already-persisted duplicate projections",()=>{
  const root=row("expenses","Расходы",0,"section"), parent=row("food","Продукты",1,"group");
  const custom:BudgetCategory={id:"server",title:"Для дома",flow:"expense",parent_id:"food"};
  const fresh=applyCatalog([root,parent],[custom]);
  expect(fresh.filter(r=>r.id==="server").map(r=>r.indent)).toEqual([2]);
  expect(applyCatalog(fresh,[custom])).toEqual(fresh);
  const child=row("legacy","Для дома",2,"line");
  child.months[0]=25;
  const saved=applyCatalog([root,parent,child,row("server","Для дома",1,"line")],[custom]);
  expect(saved.map(r=>r.id)).toEqual(["expenses","food","server"]);
  expect(saved[2]!.months[0]).toBe(25);
});
