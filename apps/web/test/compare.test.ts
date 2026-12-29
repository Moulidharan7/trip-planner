import { describe, expect, it } from "vitest";
import type { Festival } from "@kc/schema";
import { cleanIds, compareSearch, toggleId } from "../src/islands/compare/store";
import { bestIndexes, crowdIn, festivalMonths, festivalsIn, fmtFestRange, groupFit, seasonIn } from "../src/islands/compare/util";

const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fest = (id: string, start: string, end: string, destinations: string[]): Festival =>
  ({ id, name: id, start, end, destinations, desc: "x", confirmed: true, source: "https://example.org" }) as Festival;

describe("compare store", () => {
  it("cleans ids: unique, valid slugs, known, max 3", () => {
    const known = new Set(["coorg", "ooty", "goa", "munnar"]);
    expect(cleanIds("coorg, OOTY,coorg,<x>,nope,goa,munnar", known)).toEqual(["coorg", "ooty", "goa"]);
    expect(cleanIds(["coorg", 5, null])).toEqual(["coorg"]);
    expect(cleanIds(null)).toEqual([]);
  });
  it("toggles with a max of 3", () => {
    expect(toggleId(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleId(["a", "b"], "a")).toEqual(["b"]);
    expect(toggleId(["a", "b", "c"], "d")).toBeNull();
  });
  it("builds the compare search string", () => {
    expect(compareSearch(["coorg", "ooty"], "c=bengaluru&d=3")).toBe("ids=coorg,ooty&c=bengaluru&d=3");
    expect(compareSearch(["coorg"], "")).toBe("ids=coorg");
  });
});

describe("compare util", () => {
  it("lists festival months, wrapping over the new year", () => {
    expect(festivalMonths({ start: "2027-01-14", end: "2027-01-14" })).toEqual([1]);
    expect(festivalMonths({ start: "2027-09-30", end: "2027-10-09" })).toEqual([9, 10]);
    expect(festivalMonths({ start: "2027-12-30", end: "2028-01-02" })).toEqual([12, 1]);
  });
  it("finds festivals at a place in the month", () => {
    const list = [fest("b", "2027-01-20", "2027-01-22", ["coorg"]), fest("a", "2027-01-05", "2027-01-05", ["coorg"]), fest("c", "2027-03-01", "2027-03-02", ["coorg"]), fest("d", "2027-01-01", "2027-01-01", ["ooty"])];
    expect(festivalsIn(list, "coorg", 1).map((f) => f.id)).toEqual(["a", "b"]);
    expect(festivalsIn(undefined, "coorg", 1)).toEqual([]);
  });
  it("formats festival dates", () => {
    expect(fmtFestRange({ start: "2027-01-14", end: "2027-01-14" }, M)).toBe("14 Jan");
    expect(fmtFestRange({ start: "2027-01-21", end: "2027-01-25" }, M)).toBe("21–25 Jan");
    expect(fmtFestRange({ start: "2027-09-30", end: "2027-10-09" }, M)).toBe("30 Sep – 9 Oct");
  });
  it("rates season and crowds for the month", () => {
    const d = { best: [10, 11, 12, 1], peak: [12], closures: [{ months: [7], reason: "closed", hard: true }] };
    expect(seasonIn(d, 1)).toBe("good");
    expect(seasonIn(d, 5)).toBe("off");
    expect(seasonIn(d, 7)).toBe("closed");
    expect(crowdIn(d, { month: 12 })).toBe("peak");
    expect(crowdIn(d, { month: 12, longWeekend: true })).toBe("peakLw");
    expect(crowdIn(d, { month: 1, longWeekend: true })).toBe("calm");
  });
  it("lowers group fit by kids / seniors fit", () => {
    const d = { fit: { family: 5, friends: 4, couple: 3, solo: 2, kids: 3, seniors: 2 } };
    expect(groupFit(d, { group: "family", kids: false, seniors: false })).toBe(5);
    expect(groupFit(d, { group: "family", kids: true, seniors: false })).toBe(3);
    expect(groupFit(d, { group: "family", kids: true, seniors: true })).toBe(2);
  });
  it("marks the best value of a row, none on ties or single columns", () => {
    expect(bestIndexes([80, 92, 92], true)).toEqual([1, 2]);
    expect(bestIndexes([5, 3.5, 9], false)).toEqual([1]);
    expect(bestIndexes([undefined, 70], true)).toEqual([]);
    expect(bestIndexes([4, 4], true)).toEqual([]);
  });
});
