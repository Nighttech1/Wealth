import { describe, expect, it, vi, beforeEach } from "vitest";
import { applyDemoDataWipeIfNeeded, CURRENT_DEMO_WIPE_VERSION, DEMO_WIPE_VERSION_KEY } from "./demoDataWipe";
import { PENDING_CLOUD_RESET_KEY } from "../services/cloudSync";
import { USER_DATA_FLAG_KEY } from "../services/appBackup";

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

describe("demoDataWipe", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", mockStorage());
  });

  it("удаляет finance-* кроме настроек и помечает облачный сброс", () => {
    localStorage.setItem("finance-portfolio", "{}");
    localStorage.setItem("finance-budget-store", "{}");
    localStorage.setItem("finance-ai-api-key", "keep");

    applyDemoDataWipeIfNeeded();

    expect(localStorage.getItem("finance-portfolio")).toBeNull();
    expect(localStorage.getItem("finance-budget-store")).toBeNull();
    expect(localStorage.getItem("finance-ai-api-key")).toBe("keep");
    expect(localStorage.getItem(DEMO_WIPE_VERSION_KEY)).toBe(CURRENT_DEMO_WIPE_VERSION);
    expect(localStorage.getItem(PENDING_CLOUD_RESET_KEY)).toBe("1");
    expect(localStorage.getItem(USER_DATA_FLAG_KEY)).toBe("1");
  });

  it("не повторяет очистку", () => {
    localStorage.setItem(DEMO_WIPE_VERSION_KEY, CURRENT_DEMO_WIPE_VERSION);
    localStorage.setItem("finance-portfolio", "stay");

    applyDemoDataWipeIfNeeded();

    expect(localStorage.getItem("finance-portfolio")).toBe("stay");
  });

  it("на пустом новом браузере не ставит pending reset", () => {
    applyDemoDataWipeIfNeeded();

    expect(localStorage.getItem(DEMO_WIPE_VERSION_KEY)).toBe(CURRENT_DEMO_WIPE_VERSION);
    expect(localStorage.getItem(PENDING_CLOUD_RESET_KEY)).toBeNull();
    expect(localStorage.getItem(USER_DATA_FLAG_KEY)).toBe("1");
  });
});

it("preserves existing budget entries on devices without the historical demo flag",()=>{
  const storage=mockStorage();vi.stubGlobal("localStorage",storage);
  const raw=JSON.stringify({years:[2026],rowsByYear:{2026:[{id:"custom",months:[5000]}]}});
  storage.setItem("finance-budget-store",raw);
  applyDemoDataWipeIfNeeded();
  expect(storage.getItem("finance-budget-store")).toBe(raw);
  expect(storage.getItem(PENDING_CLOUD_RESET_KEY)).toBeNull();
});
