import { describe, expect, it } from "vitest";
import { mergeSaved, type SavedData } from "../src/lib/accountSync";
import { makeT, safeNext } from "../src/lib/account";
import { reportUrl } from "../src/lib/client";

const trip = (id: string, savedAt: number, name = id) => ({ id, name, state: "TN", url: `/d/${id}`, savedAt });

describe("mergeSaved", () => {
  it("unions by id, newest savedAt wins, newest first", () => {
    const a: SavedData = { items: [trip("ooty", 10, "old"), trip("coorg", 5)], removed: {} };
    const b: SavedData = { items: [trip("ooty", 20, "new"), trip("munnar", 15)], removed: {} };
    const m = mergeSaved(a, b);
    expect(m.items.map((t) => [t.id, t.name])).toEqual([
      ["ooty", "new"],
      ["munnar", "munnar"],
      ["coorg", "coorg"],
    ]);
  });

  it("a removal on one device beats an older save on another", () => {
    const phone: SavedData = { items: [], removed: { ooty: 30 } };
    const laptop: SavedData = { items: [trip("ooty", 10)], removed: {} };
    expect(mergeSaved(laptop, phone)).toEqual({ items: [], removed: { ooty: 30 } });
  });

  it("saving again after a removal brings it back and drops the tombstone", () => {
    const m = mergeSaved({ items: [trip("ooty", 40)], removed: {} }, { items: [], removed: { ooty: 30 } });
    expect(m.items.map((t) => t.id)).toEqual(["ooty"]);
    expect(m.removed).toEqual({});
  });

  it("is idempotent and symmetric", () => {
    const a: SavedData = { items: [trip("a", 1), trip("b", 2)], removed: { c: 3 } };
    const b: SavedData = { items: [trip("c", 1), trip("d", 4)], removed: { a: 0 } };
    const m = mergeSaved(a, b);
    expect(mergeSaved(m, m)).toEqual(m);
    expect(mergeSaved(b, a)).toEqual(m);
  });
});

describe("account helpers", () => {
  it("safeNext only allows same-site paths", () => {
    expect(safeNext("/hi/saved")).toBe("/hi/saved");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("/api/me", "/x")).toBe("/x");
    expect(safeNext(null, "/ta")).toBe("/ta");
  });
  it("makeT fills params", () => {
    expect(makeT({ k: "Hi {name}" })("k", { name: "Asha" })).toBe("Hi Asha");
    expect(makeT({})("missing")).toBe("missing");
  });
  it("reportUrl points to the feedback form, never GitHub", () => {
    expect(reportUrl("Ooty (ooty): ")).toBe("/feedback?kind=data&subject=Ooty+%28ooty%29%3A+");
    expect(reportUrl("x", { page: "/hi/d/ooty", lang: "hi" })).toBe("/hi/feedback?kind=data&subject=x&page=%2Fhi%2Fd%2Footy");
    expect(reportUrl("x")).not.toContain("github");
  });
});
