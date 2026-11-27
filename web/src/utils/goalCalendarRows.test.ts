import { expect, it } from "vitest";
import { buildGoalChartData } from "./goalChart";
import { goalCalendarRows } from "./goalCalendarRows";

it("keeps the year, cents and cumulative balance across chart ranges", () => {
  const history = goalCalendarRows([{period:"Q4 2031",granularity:"quarter",plan:100,fact:10},
    {period:"Янв 2032",granularity:"month",plan:9,fact:6}], "month");
  expect(history.map(r=>r.period)).toEqual(["Окт 2031","Ноя 2031","Дек 2031","Янв 2032"]);
  const goal = {id:"qa",title:"Цель",target:1000,saved:16,history};
  const chart = buildGoalChartData(goal,"3m");
  expect(chart.filter(p=>!p.isFuture).at(-1)?.cumulativeActual).toBeCloseTo(16);
  expect(chart.find(p=>p.isFuture)?.month).toBe("Фев 2032");
  expect(goalCalendarRows(history,"year").map(r=>r.plan)).toEqual([100,9]);
});
