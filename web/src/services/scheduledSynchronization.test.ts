import { expect, it, vi } from "vitest";
import { synchronizeFinancialRecords, syncOnStartup } from "./cloudSync";

it("merges independent edits and preserves competing local edits between refreshes", async () => {
  const values = new Map<string,string>();
  const storage = {
    get length() { return values.size; },
    key:(index:number)=>Array.from(values.keys())[index] ?? null,
    getItem:(key:string)=>values.get(key) ?? null,
    setItem:(key:string,value:string)=>values.set(key,value),
  };
  const portfolio = "finance-portfolio", goals = "finance-goals";
  const server = {updated_at:"2026-11-01T10:00:00Z", keys:{[portfolio]:"100",[goals]:"20"}};
  let writes = 0;
  vi.stubGlobal("localStorage",storage);
  vi.stubGlobal("fetch",async (_url:string,init:RequestInit)=>{
    if (init.method === "PUT") {
      const data = JSON.parse(String(init.body));
      expect(data.expected_revision).toBe(server.updated_at);
      expect(data.keys).not.toHaveProperty("finance-ai-api-key");
      Object.assign(server.keys,data.keys);
      server.updated_at = data.updated_at;
      writes++;
    }
    return Response.json(server);
  });
  try {
    await syncOnStartup();
    storage.setItem(portfolio,"110");
    storage.setItem("finance-ai-api-key","device-only");
    server.keys[goals]="30";
    await expect(synchronizeFinancialRecords()).resolves.toEqual({applied:true,message:""});
    expect(server.keys[portfolio]).toBe("110");
    expect(storage.getItem(goals)).toBe("30");
    storage.setItem(portfolio,"120");
    server.keys[portfolio]="130";
    expect((await synchronizeFinancialRecords()).message).toContain("двух устройствах");
    expect(storage.getItem(portfolio)).toBe("120");
    expect(server.keys[portfolio]).toBe("130");
    expect(writes).toBe(1);
  } finally {vi.unstubAllGlobals();}
});
