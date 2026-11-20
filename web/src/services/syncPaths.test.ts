import { describe, expect, it, vi, afterEach } from "vitest";

describe("syncStateUrlCandidates", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("в production пробует data-sync до api", async () => {
    vi.stubEnv("PROD", true);
    vi.resetModules();
    const { syncStateUrlCandidates } = await import("./syncPaths");
    expect(syncStateUrlCandidates()).toEqual([
      "/data-sync/state",
      "/api/v1/sync/state",
    ]);
  });

  it("в dev только стандартный api путь", async () => {
    vi.stubEnv("PROD", false);
    vi.resetModules();
    const { syncStateUrlCandidates } = await import("./syncPaths");
    expect(syncStateUrlCandidates()[0]).toMatch(/\/api\/v1\/sync\/state$/);
  });
});
