import { describe, expect, it } from "vitest";
import type { FinancialGoal } from "../data/mockFinancialGoals";
import { brokerGoalHistory, type GoalAccount } from "./brokerGoalHistory";

const goal: FinancialGoal = {
  id: "linked-car", title: "На машину", target: 5000, saved: 99999,
  history: [
    {period:"Q3", granularity:"quarter", fact:70000, plan:70000},
    {period:"Июн", granularity:"month", fact:90, plan:90},
    {period:"Май 2026", granularity:"month", fact:99999, plan:0},
    {period:"Сен 2026", granularity:"month", fact:89000, plan:25},
    {period:"Янв 2027", granularity:"month", fact:75000, plan:75},
  ],
};
const source: GoalAccount = {
  amount:"1234.56", observed_at:"2026-10-31T22:00:00Z",
  month_ends:{
    "2026-08":{amount:"0",positions:null},
    "2026-10":{amount:"2000",positions:null},
    "2026-11":{amount:"1500",positions:null},
  },
};

describe("broker goal history", () => {
  it("uses observed balances and the latest Moscow month, without summing balances or local facts", () => {
    const points = brokerGoalHistory(goal, source);
    expect(points.map(point => [point.month, point.cumulativeActual])).toEqual([
      ["Авг 2026",0], ["Сен 2026",null], ["Окт 2026",2000],
      ["Ноя 2026",1234.56], ["Дек 2026",null], ["Янв 2027",null],
    ]);
    expect(points.at(-1)?.cumulativePlanned).toBe(1309.56);
    expect(points[1].plannedMonthly).toBe(25);
    expect(points.at(-1)?.plannedMonthly).toBe(75);
    expect(brokerGoalHistory(goal, source,"3m").at(0)?.month).toBe("Сен 2026");
  });

  it("leaves plans intact when the account is unavailable and never promotes a plan or legacy fact to a balance", () => {
    const plans = brokerGoalHistory(goal,null);
    expect(plans.every(point => point.cumulativeActual === null && point.cumulativePlanned === null)).toBe(true);
    expect(plans.reduce((sum, point) => sum + (point.plannedMonthly ?? 0),0)).toBe(100);
  });

  it("keeps an isolated current snapshot and produces no synthetic history or plan", () => {
    const points = brokerGoalHistory({...goal, history:[]},{...source,month_ends:{},amount:"0"});
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({month:"Ноя 2026",cumulativeActual:0,cumulativePlanned:null,plannedMonthly:null});
  });
});
