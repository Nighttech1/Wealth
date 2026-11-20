import { describe, expect, it } from "vitest";
import {
  hasMeaningfulSyncData,
  shouldPullRemote,
  shouldPushLocal,
  type RemoteSyncState,
} from "./cloudSync";

describe("cloudSync legacy merge rules", () => {
  it("pulls when server is newer and has keys", () => {
    const remote: RemoteSyncState = {
      updated_at: "2030-01-02T00:00:00.000Z",
      keys: { "finance-portfolio": "[]" },
    };
    expect(shouldPullRemote(Date.parse("2030-01-01T00:00:00.000Z"), remote)).toBe(true);
  });

  it("does not pull when local is newer", () => {
    const remote: RemoteSyncState = {
      updated_at: "2020-01-01T00:00:00.000Z",
      keys: { "finance-portfolio": "[]" },
    };
    expect(
      shouldPullRemote(Date.parse("2030-01-01T00:00:00.000Z"), remote, {
        "finance-portfolio": "[]",
      }),
    ).toBe(false);
  });

  it("pulls when local storage is empty but server has data", () => {
    const remote: RemoteSyncState = {
      updated_at: "2020-01-01T00:00:00.000Z",
      keys: { "finance-portfolio": '[{"id":"a"}]' },
    };
    expect(shouldPullRemote(0, remote, {})).toBe(true);
  });

  it("does not pull empty remote", () => {
    const remote: RemoteSyncState = { updated_at: "2030-01-01T00:00:00.000Z", keys: {} };
    expect(shouldPullRemote(0, remote)).toBe(false);
  });

  it("pushes when local has data and server is empty", () => {
    expect(shouldPushLocal(0, { updated_at: null, keys: {} }, { "finance-x": "1" })).toBe(
      true,
    );
  });

  it("does not push when local has no keys", () => {
    expect(shouldPushLocal(0, null, {})).toBe(false);
  });
});

describe("cloudSync anti-zero (Sputnik model)", () => {
  it("сервер пустой + локально есть данные → meaningful только локально", () => {
    const remote: RemoteSyncState = { updated_at: "2030-01-01T00:00:00.000Z", keys: {} };
    const local = { "finance-portfolio": '[{"id":"a"}]' };
    expect(hasMeaningfulSyncData(remote.keys)).toBe(false);
    expect(hasMeaningfulSyncData(local)).toBe(true);
    expect(remote.keys).toEqual({});
  });

  it("сервер с данными → meaningful", () => {
    const remote: RemoteSyncState = {
      updated_at: "2030-01-01T00:00:00.000Z",
      keys: { "finance-portfolio": '{"categories":[{"id":"c1"}]}' },
    };
    expect(hasMeaningfulSyncData(remote.keys)).toBe(true);
  });
});
