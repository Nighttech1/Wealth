import { afterEach, describe, expect, it, vi } from "vitest";
import { parsingApi } from "./parsingApi";

describe("parsingApi parser status", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads parser status from API", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ enabled: false }),
      }),
    );

    const status = await parsingApi.getParserStatus();
    expect(status.enabled).toBe(false);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/parsing/parser-status"),
      expect.objectContaining({ headers: expect.any(Object) }),
    );
  });

  it("sends enabled flag on update", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ enabled: true }),
      }),
    );

    const status = await parsingApi.setParserStatus(true);
    expect(status.enabled).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/parsing/parser-status"),
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ enabled: true }),
      }),
    );
  });
});
