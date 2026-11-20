import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APP_ACCESS_SESSION_KEY,
  isAccessPasswordValid,
  isAppAccessUnlocked,
  lockAppAccess,
  normalizeAccessPassword,
  unlockAppAccess,
} from "./appAccessGate";

function mockSessionStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

describe("appAccessGate", () => {
  beforeEach(() => {
    vi.stubGlobal("sessionStorage", mockSessionStorage());
  });

  afterEach(() => {
    lockAppAccess();
    vi.unstubAllGlobals();
  });

  it("accepts the configured password case-insensitively", () => {
    expect(isAccessPasswordValid("forward unto dawn")).toBe(true);
    expect(isAccessPasswordValid("Forward Unto Dawn")).toBe(true);
    expect(isAccessPasswordValid("  forward   unto   dawn  ")).toBe(true);
  });

  it("rejects wrong password", () => {
    expect(isAccessPasswordValid("wrong")).toBe(false);
    expect(isAccessPasswordValid("forward unto")).toBe(false);
  });

  it("normalizes spaces", () => {
    expect(normalizeAccessPassword("  Forward\tUnto\nDawn ")).toBe("forward unto dawn");
  });

  it("tracks unlock in sessionStorage", () => {
    expect(isAppAccessUnlocked()).toBe(false);
    unlockAppAccess();
    expect(isAppAccessUnlocked()).toBe(true);
    expect(sessionStorage.getItem(APP_ACCESS_SESSION_KEY)).toBe("1");
    lockAppAccess();
    expect(isAppAccessUnlocked()).toBe(false);
  });
});
