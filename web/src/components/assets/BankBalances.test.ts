import { describe, expect, it } from "vitest";
import { mockPortfolio } from "../../data/mockAssets";
import type { Balance } from "./BankBalances";
import { resolveBalances } from "./BankBalances";

function account(id:string, amount:number, asset_id:string | null = null):Balance {
  return {id,name:id,amount,asset_id,origin:"broker",account_type:null,observed_at:"2026-01-01T00:00:00Z"};
}

describe("capital from bank balances and manual valuations", () => {
  const example = mockPortfolio.categories[0]!;
  it("keeps an untouched example out until it is confirmed", () => {
    expect(resolveBalances([account("A",120)], [example]).total).toBe(120);
    expect(resolveBalances([account("A",120)], [example],[example.id]).total).toBe(120 + example.totalRub);
  });
  it("includes a matched account once even in a pending category", () => {
    const assetId = example.items[0]!.id;
    const result = resolveBalances([account("A",120,assetId),account("B",30),account("C",400,"@skip")],[example]);
    expect(result.total).toBe(150);
    expect(result.valued[0]!.items.map(i=>i.id)).toEqual([assetId]);
    expect(result.separate.map(s=>s.id)).toEqual(["B"]);
  });
  it("adds a distinct manual position and replaces the linked one", () => {
    const manual = {...example, items: example.items.slice(0,2)};
    const result = resolveBalances([account("A",120,manual.items[0]!.id),account("B",30)],[manual]);
    expect(result.pending).toHaveLength(0);
    expect(result.total).toBe(manual.items[1]!.valueRub + 150);
  });
});
