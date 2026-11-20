import { beforeEach, describe, expect, it, vi } from "vitest";
import { budget2025Rows } from "../data/budget2025";
import {
  captureColumnSnapshot,
  ensurePlanSnapshot,
  getMonthPhase,
  getPlanSnapshot,
  loadPlanSnapshots,
  savePlanSnapshots,
  shouldShowFactDonut,
} from "./budgetPlanSnapshots";

function mockLocalStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  });
}

describe("budgetPlanSnapshots", () => {
  beforeEach(() => {
    mockLocalStorage();
    vi.restoreAllMocks();
    mockLocalStorage();
  });

  it("создаёт снимок плана при первом обращении", () => {
    ensurePlanSnapshot(2026, 3, budget2025Rows);
    const snap = getPlanSnapshot(2026, 3);
    expect(snap).toBeDefined();
    expect(snap!["income-gip"]).toBe(budget2025Rows.find((r) => r.id === "income-gip")!.months[3]);
  });

  it("не перезаписывает существующий снимок", () => {
    savePlanSnapshots({ "2026:3": { food: 999 } });
    ensurePlanSnapshot(2026, 3, budget2025Rows);
    expect(getPlanSnapshot(2026, 3)!["food"]).toBe(999);
  });

  it("определяет фазу месяца", () => {
    expect(getMonthPhase(2026, 2, 2026, 3)).toBe("past");
    expect(getMonthPhase(2026, 3, 2026, 3)).toBe("current");
    expect(getMonthPhase(2026, 4, 2026, 3)).toBe("future");
  });

  it("shouldShowFactDonut — факт только для прошедших месяцев", () => {
    expect(shouldShowFactDonut("past")).toBe(true);
    expect(shouldShowFactDonut("current")).toBe(false);
    expect(shouldShowFactDonut("future")).toBe(false);
  });

  it("captureColumnSnapshot сохраняет все строки", () => {
    const snap = captureColumnSnapshot(budget2025Rows, 4);
    expect(Object.keys(snap).length).toBe(budget2025Rows.length);
    expect(loadPlanSnapshots()).toEqual({});
  });
});
