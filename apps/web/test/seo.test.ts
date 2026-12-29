import { describe, expect, it } from "vitest";
import { clip, listNames, monthRanges } from "../src/lib/seo";

const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

describe("monthRanges", () => {
  it.each([
    [[10, 11, 12, 1, 2, 3], "Oct–Mar"],
    [[3, 4, 5, 9, 10], "Mar–May, Sep–Oct"],
    [[12, 1], "Dec–Jan"],
    [[5], "May"],
    [[1, 3, 5], "Jan, Mar, May"],
    [[2, 1, 3, 3], "Jan–Mar"],
  ])("%j → %s", (months, out) => {
    expect(monthRanges(months, M)).toBe(out);
  });
  it("returns null for all year or nothing", () => {
    expect(monthRanges([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], M)).toBeNull();
    expect(monthRanges([], M)).toBeNull();
  });
});

describe("listNames", () => {
  it("joins up to three names", () => {
    expect(listNames(["A"])).toBe("A");
    expect(listNames(["A", "B"])).toBe("A and B");
    expect(listNames(["A", "B", "C", "D"])).toBe("A, B and C");
    expect(listNames([])).toBe("");
  });
});

describe("clip", () => {
  it("keeps short text and cuts long text on a word boundary", () => {
    expect(clip("short", 10)).toBe("short");
    const out = clip("one two three four five six seven", 16);
    expect(out).toBe("one two three…");
    expect(out.length).toBeLessThanOrEqual(16);
  });
});
