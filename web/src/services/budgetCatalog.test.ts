import { expect, it } from "vitest";
import type { BudgetTableRow } from "../data/budget2025";
import { applyCatalog, budgetChoices, budgetLayout, type BudgetCategory } from "./budgetCatalog";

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

it("переносит план удалённой группы один раз при повторной загрузке старого бюджета", () => {
  const expense=row("expenses","Расходы",0,"section");
  const parent=row("old","Развлечения",1,"group");
  const child=row("child","Кино",2,"line");
  const fallback=row("exp-unmapped","Неразмеченный расход",1,"line");
  parent.months[1]=250; child.months[1]=250; fallback.months[1]=50;
  const catalog:BudgetCategory[]=[{id:fallback.id,title:fallback.label,flow:"expense"}];
  const deleted={old:"expense",child:"expense"} as const;
  const output=budgetLayout([expense,parent,child,fallback],catalog,deleted);
  expect(output.map(x=>x.id)).toEqual([expense.id,fallback.id]);
  expect(output[1]!.months[1]).toBe(300);
  expect(budgetLayout(output,catalog,deleted)).toEqual(output);
});

it("keeps owner choices and real operations, omitting empty historical examples in both screens", () => {
  const root = row("expenses", "Расходы", 0, "section");
  const unused = row("restaurants", "По ресторанам", 1, "line");
  const food = row("food", "Хавчик", 1, "line");
  const owner = row("custom", "Для семьи", 1, "line");
  const entries: BudgetCategory[] = [
    {id:unused.id, title:unused.label, flow:"expense", inactive:true},
    {id:food.id, title:food.label, flow:"expense"},
  ];
  const rows = budgetLayout([root, unused, owner], entries, {});
  expect(budgetChoices(rows, entries).map(c => c.id)).toEqual(["custom", "food"]);
  unused.months[3] = 500;
  expect(budgetLayout([root, unused], entries, {}).map(r => r.id)).toContain("restaurants");
});

it("uses the server category id for a saved budget row with the same title and direction", () => {
  const expense = row("expenses","Расходы",0,"section");
  const local = row("old-local-gym"," ЗАЛ ",1,"line");
  local.months[1] = 300;
  const entries: BudgetCategory[] = [
    {id:"gym",title:"Зал",flow:"expense",inactive:true},
    {id:"incoming-gym",title:"ЗАЛ",flow:"income",inactive:true},
  ];
  expect(budgetChoices(budgetLayout([expense,local],entries,{}),entries).map(c=>c.id)).toEqual(["gym"]);
});
