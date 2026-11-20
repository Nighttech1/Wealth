import { describe, expect, it, beforeEach, vi } from "vitest";
import { TrendingUp } from "lucide-react";
import type { AssetCategory } from "../types/asset";
import {
  ASSETS_SNAPSHOT_STORAGE_KEY,
  MARKET_SNAPSHOT_STORAGE_KEY,
  loadSnapshots,
  syncSnapshotsFromPortfolio,
} from "./assetDynamicsSnapshots";
import { buildAssetDynamicsTable } from "./assetDynamics";

function mockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
    get length() {
      return store.size;
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
  };
}

const sampleCategories: AssetCategory[] = [
  {
    id: "liquidity",
    title: "Ликвидность",
    totalRub: 100_000,
    color: "#22d3ee",
    items: [{ id: "cash", name: "Наличные", valueRub: 100_000, metric: "—", icon: TrendingUp }],
  },
];

describe("assetDynamicsSnapshots", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", mockStorage());
  });

  it("хранит снимки активов и рынка раздельно", () => {
    syncSnapshotsFromPortfolio(sampleCategories, new Date("2026-06-15"), ASSETS_SNAPSHOT_STORAGE_KEY);
    syncSnapshotsFromPortfolio(
      [
        {
          id: "stocks",
          title: "Акции",
          totalRub: 50_000,
          color: "#a78bfa",
          items: [{ id: "sber", name: "Сбер", valueRub: 50_000, metric: "—", icon: TrendingUp }],
        },
      ],
      new Date("2026-06-15"),
      MARKET_SNAPSHOT_STORAGE_KEY,
    );

    expect(loadSnapshots(ASSETS_SNAPSHOT_STORAGE_KEY)["2026-06"]?.cash).toBe(100_000);
    expect(loadSnapshots(MARKET_SNAPSHOT_STORAGE_KEY)["2026-06"]?.sber).toBe(50_000);
    expect(loadSnapshots(ASSETS_SNAPSHOT_STORAGE_KEY)["2026-06"]?.sber).toBeUndefined();
  });

  it("подставляет стоимости активов в таблицу динамики текущего месяца", () => {
    syncSnapshotsFromPortfolio(sampleCategories, new Date("2026-06-15"), ASSETS_SNAPSHOT_STORAGE_KEY);
    const { rows, columns } = buildAssetDynamicsTable(
      sampleCategories,
      "month",
      2026,
      new Date("2026-06-15"),
      ASSETS_SNAPSHOT_STORAGE_KEY,
    );
    const junCol = columns.find((c) => c.id === "2026-06");
    const cashRow = rows.find((r) => r.id === "cash");
    expect(junCol).toBeDefined();
    expect(cashRow?.months[junCol!.id]).toBe(100_000);
  });
});
