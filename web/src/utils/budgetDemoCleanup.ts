import { budget2025Rows, budget2026Rows, type BudgetTableRow } from "../data/budget2025";
import { populateBudgetLineRows } from "./budgetLineSeed";
import type { PlanSnapshotStore } from "./budgetPlanSnapshots";

type BudgetValues = Record<string, BudgetTableRow[]>;

function sampleTables(year: number, rows: BudgetTableRow[]) {
  const examples: BudgetTableRow[][] = [];
  if (year===2025 || year===2026) {
    const original = year===2025 ? budget2025Rows : budget2026Rows;
    examples.push(original, populateBudgetLineRows(original,year));
  }
  // Early demos could also distribute the deterministic seed over an empty custom layout.
  if (rows.some(r=>r.kind==="line")) {
    const blank = rows.map(r=>({...r,months:r.months.map(()=>null)}));
    examples.push(populateBudgetLineRows(blank,year));
  }
  return examples;
}

function matchesTrace(row:BudgetTableRow, seed:BudgetTableRow) {
  // Several distinct non-zero entries on the same dated row identify its sequence;
  // one amount, a familiar label or twelve repetitions of rent cannot identify a demo.
  const matches = new Set(seed.months.filter((n,i)=>n!=null && n!==0 && n===row.months[i]));
  return matches.size >= 3;
}

/** Clears identifiable generated amounts only. Category identities, notes and new/edited
 * amounts survive. Runs after restoring older backups as well as on the initial cloud pull. */
export function cleanBudgetExamples(byYear: BudgetValues, snapshots: PlanSnapshotStore) {
  const rowsByYear = {...byYear};
  const plans = {...snapshots};
  for (const [year, originalRows] of Object.entries(byYear)) {
    let rows = originalRows;
    for (const example of sampleTables(Number(year), rows)) {
      const source = new Map(example.map(row=>[row.id,row]));
      const identified = new Set(rows.filter(row=>{
        const seed=source.get(row.id);
        return seed && seed.kind===row.kind && matchesTrace(row,seed);
      }).map(row=>row.id));
      // Corroboration by separate rows prevents accidental matches in an otherwise real budget.
      const traces = rows.filter(row=>identified.has(row.id) && (row.kind==="line" || row.kind==="group"));
      const exactTrace = traces.some(row=>source.get(row.id)!.months.every((n,i)=>n===row.months[i]));
      if (traces.length<2 || !exactTrace) continue;
      rows = rows.map(row=>{
        const seed = source.get(row.id);
        if (!seed || seed.kind!==row.kind) return row;
        const exact = seed.months.some(n=>n!=null) && seed.months.every((n,i)=>n===row.months[i]);
        if (!identified.has(row.id) && !exact) return row;
        return {...row, months:row.months.map((n,i)=>n===seed.months[i] ? null : n)};
      });
      rowsByYear[year] = rows;
      for (const [key, snapshot] of Object.entries(plans)) {
        const [fy,month] = key.split(":");
        const index = Number(month);
        if (fy!==year || !Number.isInteger(index) || index<0 || index>=12) continue;
        // A frozen plan is independent. Require the whole set of nonzero example cells
        // in that column (including distinct child rows), never remove a lone similar value.
        const known = example.filter(r=>r.months[index]!=null && r.months[index]!==0);
        if (known.filter(r=>r.kind==="line" || r.kind==="group").length<3 ||
            !known.every(r=>snapshot[r.id]===r.months[index])) continue;
        const clean = {...snapshot};
        for (const seed of example) {
          if (seed.months[index]!=null && clean[seed.id]===seed.months[index]) clean[seed.id]=null;
        }
        plans[key] = clean;
      }
    }
  }
  return {rowsByYear,snapshots:plans};
}
