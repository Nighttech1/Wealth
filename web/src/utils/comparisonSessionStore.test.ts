import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAndSaveSession,
  deleteComparisonSession,
  loadComparisonSession,
  loadComparisonSessions,
} from "./comparisonSessionStore";

function mockStorage() {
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
    get length() {
      return store.size;
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
  };
}

describe("comparisonSessionStore", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", mockStorage());
  });

  it("сохраняет и загружает сессию", () => {
    const session = createAndSaveSession("Тест A");
    expect(session.name).toBe("Тест A");
    const loaded = loadComparisonSession(session.id);
    expect(loaded?.name).toBe("Тест A");
    expect(loadComparisonSessions()).toHaveLength(1);
  });

  it("удаляет сессию", () => {
    const session = createAndSaveSession("Удалить");
    deleteComparisonSession(session.id);
    expect(loadComparisonSession(session.id)).toBeNull();
  });
});
