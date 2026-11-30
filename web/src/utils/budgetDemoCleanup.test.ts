import { expect, it } from "vitest";
import { budget2025Rows, budget2026Rows, getBudgetPlanFactForMonth } from "../data/budget2025";
import { cleanBudgetExamples } from "./budgetDemoCleanup";
import { populateBudgetLineRows } from "./budgetLineSeed";
import { captureColumnSnapshot } from "./budgetPlanSnapshots";
import { recalculateBudgetRollups } from "./budgetRollups";

it.each([[2025,budget2025Rows],[2026,budget2026Rows]] as const)("очищает воспроизводимый образец %s, сохраняя ручные значения", (year, original)=>{
  const rows = populateBudgetLineRows(original,year);
  const snapshot = captureColumnSnapshot(rows,9);
  const food = rows.find(r=>r.id==="food")!;
  food.months[3] = 999.99;
  food.label = "Продукты семьи";
  const extra = {...food,id:"custom",months:food.months.map(()=>123)};
  const clean = cleanBudgetExamples({[year]:[...rows,extra]}, {[`${year}:9`]:{...snapshot,custom:48}});
  const output = recalculateBudgetRollups(clean.rowsByYear[year]);
  expect(output.find(r=>r.id==="food")).toMatchObject({label:"Продукты семьи",months:food.months.map((_,i)=>i===3?999.99:null)});
  expect(output.find(r=>r.id==="custom")).toEqual(extra);
  expect(clean.snapshots[`${year}:9`]).toMatchObject({custom:48,food:null});
  expect(cleanBudgetExamples(clean.rowsByYear,clean.snapshots)).toEqual(clean);
});

it("не стирает совпадение одной суммы или однотипные регулярные платежи",()=>{
  const rows=populateBudgetLineRows(budget2025Rows,2025);
  const food=rows.find(r=>r.id==="food")!;
  const data={2025:[{...food,months:food.months.map((v,i)=>i===5?v:6350)}]};
  const plans={"2025:5":{food:food.months[5]}};
  expect(cleanBudgetExamples(data,plans)).toEqual({rowsByYear:data,snapshots:plans});
  expect(getBudgetPlanFactForMonth(2026,1).income).toEqual({plan:0,fact:0,slices:[]});
});

it("полностью убирает суммы исходного демонстрационного года и любой его повторный импорт",()=>{
  for (const rows of [budget2025Rows,populateBudgetLineRows(budget2025Rows,2025)]) {
    const clean=cleanBudgetExamples({2025:rows},{});
    expect(recalculateBudgetRollups(clean.rowsByYear[2025]).every(row=>row.months.every(n=>n===null))).toBe(true);
  }
});

it("сохраняет даже точное совпадение снимка месяца, если для самого года демоданные не подтверждены",()=>{
  const seed=populateBudgetLineRows(budget2025Rows,2025);
  const snap={"2025:9":captureColumnSnapshot(seed,9)};
  const custom={2025:seed.map(row=>({...row,months:row.months.map((n,i)=>i===9?n:null)}))};
  expect(cleanBudgetExamples(custom,snap)).toEqual({rowsByYear:custom,snapshots:snap});
});
