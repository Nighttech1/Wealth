import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatBackupTimestamp,
  getBackupFromHistory,
  loadBackupHistory,
  pushBackupToHistory,
  restoreBackupBundle,
  type AppBackupBundle,
} from "../services/appBackup";

function mockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
    get length() {
      return store.size;
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
  };
}

function sampleBundle(iso: string): AppBackupBundle {
  return {
    version: 1,
    exportedAt: iso,
    localStorage: { "finance-test": "1" },
    database: null,
  };
}

describe("backup history", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", mockStorage());
  });

  it("хранит не более 5 копий", () => {
    for (let i = 0; i < 7; i++) {
      pushBackupToHistory(sampleBundle(`2026-06-14T10:0${i}:00.000Z`));
    }
    expect(loadBackupHistory()).toHaveLength(5);
  });

  it("форматирует дату для отображения", () => {
    const label = formatBackupTimestamp("2026-06-14T12:30:00.000Z");
    expect(label).toMatch(/2026/);
    expect(label).toMatch(/14/);
  });

  it("восстанавливает ключи finance-* из бэкапа", () => {
    localStorage.setItem("finance-old", "keep-until-overwrite");
    restoreBackupBundle({
      version: 1,
      exportedAt: "2026-06-15T12:00:00.000Z",
      localStorage: {
        "finance-budget-store": '{"years":[2026],"rowsByYear":{}}',
        "finance-old": "from-backup",
      },
    });
    expect(localStorage.getItem("finance-old")).toBe("from-backup");
    expect(localStorage.getItem("finance-budget-store")).toContain("2026");
  });

  it("getBackupFromHistory возвращает копию по индексу", () => {
    pushBackupToHistory(sampleBundle("2026-06-15T10:00:00.000Z"));
    const bundle = getBackupFromHistory(0);
    expect(bundle.exportedAt).toBe("2026-06-15T10:00:00.000Z");
  });
});
