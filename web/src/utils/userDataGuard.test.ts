import { beforeEach, describe, expect, it, vi } from "vitest";
import { markUserDataInitialized } from "../services/appBackup";
import { shouldUseDemoSeedData } from "./userDataGuard";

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

describe("userDataGuard", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", mockStorage());
  });

  it("демо-данные отключены всегда", () => {
    expect(shouldUseDemoSeedData()).toBe(false);
    markUserDataInitialized();
    expect(shouldUseDemoSeedData()).toBe(false);
  });
});
