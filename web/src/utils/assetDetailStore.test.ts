import { describe, expect, it, beforeEach, vi } from "vitest";
import { Briefcase } from "lucide-react";

function mockStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => map.delete(k),
    setItem: (k: string, v: string) => map.set(k, v),
  };
}

describe("assetDetailStore", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", mockStorage());
  });

  it("сохраняет и загружает таблицы актива", async () => {
    const { saveAssetDetail, loadAssetDetail } = await import("./assetDetailStore");
    saveAssetDetail("a1", {
      valueRows: [
        {
          period: "Янв 2026",
          granularity: "month",
          plan: 100_000,
          fact: 100_000,
          growthPlan: 0,
          growthFact: 0,
          contributionPlan: 0,
          contributionFact: 0,
        },
      ],
      profitRows: [
        { period: "Янв 2026", granularity: "month", plan: 5000, fact: 4000 },
      ],
    });
    expect(loadAssetDetail("a1")?.valueRows).toHaveLength(1);
  });
});

describe("getAssetQuickMetrics", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", mockStorage());
  });

  it("без сохранённых данных возвращает заглушку", async () => {
    const { getAssetQuickMetrics } = await import("./assetItemQuickMetrics");
    const m = getAssetQuickMetrics({
      id: "test",
      name: "Test",
      valueRub: 100_000,
      metric: "—",
      icon: Briefcase,
    });
    expect(m.hasRealData).toBe(false);
    expect(m.npvLabel).toBe("—");
  });

  it("считает NPV и IRR из сохранённых строк", async () => {
    const { saveAssetDetail } = await import("./assetDetailStore");
    const { getAssetQuickMetrics } = await import("./assetItemQuickMetrics");
    saveAssetDetail("test", {
      valueRows: [
        {
          period: "Янв 2026",
          granularity: "month",
          plan: 100_000,
          fact: 90_000,
          growthPlan: 5_000,
          growthFact: 4_000,
          contributionPlan: 0,
          contributionFact: 0,
        },
      ],
      profitRows: [
        { period: "Янв 2026", granularity: "month", plan: 5_000, fact: 4_500 },
      ],
    });
    const m = getAssetQuickMetrics(
      { id: "test", name: "T", valueRub: 90_000, metric: "—", icon: Briefcase },
      { inflationPercent: 8, baseIrrPercent: 12 },
      2026,
    );
    expect(m.hasRealData).toBe(true);
    expect(m.npvLabel).toMatch(/₽|руб/i);
    expect(m.irrLabel).toMatch(/%/);
  });
});
