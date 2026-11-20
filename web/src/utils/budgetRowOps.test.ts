import { describe, expect, it } from "vitest";
import { budget2025Rows } from "../data/budget2025";
import {
  addLineUnderRow,
  addSubLineUnderRow,
  createBudgetGroupRow,
  createBudgetLineRow,
  removeBudgetRow,
  renameBudgetRow,
  rowHasEditableCells,
} from "./budgetRowOps";
import { recalculateBudgetRollups } from "./budgetRollups";

describe("budgetRowOps", () => {
  it("добавляет строку под разделом в конец блока", () => {
    const incomeSection = budget2025Rows.find((r) => r.id === "income")!;
    const withLine = addLineUnderRow(budget2025Rows, incomeSection.id, "Строка 1");
    const line = withLine.find((r) => r.label === "Строка 1");
    expect(line?.kind).toBe("line");
    expect(line!.indent).toBe(incomeSection.indent + 1);
    const expensesIdx = withLine.findIndex((r) => r.id === "expenses");
    expect(withLine[expensesIdx - 1]?.id).toBe(line?.id);
  });

  it("подстрока превращает line в group с автосуммой", () => {
    const incomeSection = budget2025Rows.find((r) => r.id === "income")!;
    const withParent = addLineUnderRow(budget2025Rows, incomeSection.id, "Родитель");
    const parent = withParent.find((r) => r.label === "Родитель")!;
    expect(rowHasEditableCells(parent)).toBe(true);

    const withChild = addSubLineUnderRow(withParent, parent.id, "Дочерняя");
    const updatedParent = withChild.find((r) => r.id === parent.id)!;
    expect(updatedParent.kind).toBe("group");
    expect(rowHasEditableCells(updatedParent)).toBe(false);

    const child = withChild.find((r) => r.label === "Дочерняя")!;
    child.months[0] = 500;
    const rolled = recalculateBudgetRollups(withChild.map((r) => (r.id === child.id ? child : r)));
    expect(rolled.find((r) => r.id === parent.id)!.months[0]).toBe(500);
  });

  it("группа суммирует дочерние line", () => {
    const group = createBudgetGroupRow("Группа", 1);
    const line = {
      ...createBudgetLineRow("L", 2),
      months: [100, null, null, null, null, null, null, null, null, null, null, null],
    };
    const rows = recalculateBudgetRollups([group, line]);
    expect(rows[0]!.months[0]).toBe(100);
  });

  it("переименовывает строку по id", () => {
    const incomeSection = budget2025Rows.find((r) => r.id === "income")!;
    const withLine = addLineUnderRow(budget2025Rows, incomeSection.id, "Старое");
    const line = withLine.find((r) => r.label === "Старое")!;
    const renamed = renameBudgetRow(withLine, line.id, "Новое имя");
    expect(renamed.find((r) => r.id === line.id)!.label).toBe("Новое имя");
  });

  it("группа без подстрок снова становится line", () => {
    const incomeSection = budget2025Rows.find((r) => r.id === "income")!;
    const withParent = addLineUnderRow(budget2025Rows, incomeSection.id, "Родитель");
    const parent = withParent.find((r) => r.label === "Родитель")!;
    const withChild = addSubLineUnderRow(withParent, parent.id, "Дочерняя");
    const child = withChild.find((r) => r.label === "Дочерняя")!;
    const afterRemove = removeBudgetRow(withChild, child.id);
    const restored = afterRemove.find((r) => r.id === parent.id)!;
    expect(restored.kind).toBe("line");
    expect(rowHasEditableCells(restored)).toBe(true);
  });

  it("не удаляет section", () => {
    expect(() => removeBudgetRow(budget2025Rows, "income")).toThrow();
  });
});
