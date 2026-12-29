import { describe, expect, it } from "vitest";
import { GROUPS as SCHEMA_GROUPS, INTERESTS as SCHEMA_INTERESTS, LANDSCAPES as SCHEMA_LANDSCAPES } from "@kc/schema";
import { GROUPS, INTERESTS, LANDSCAPES, readQuery, writeQuery } from "../src/lib/query";

const ids = ["bengaluru", "chennai", "delhi"];
const jan = new Date("2027-01-15T10:00:00+05:30");

describe("readQuery", () => {
  it("reads the short params from the brief", () => {
    const { query, hasCity } = readQuery("c=bengaluru&d=3&m=1&g=family&k=1&l=hills,beach&i=snow", ids, jan);
    expect(hasCity).toBe(true);
    expect(query).toMatchObject({
      originId: "bengaluru",
      days: 3,
      month: 1,
      group: "family",
      kids: true,
      seniors: false,
      landscapes: ["hills", "beach"],
      interests: ["snow"],
      modes: ["road", "train", "flight"],
      overnightOK: true,
    });
  });

  it("is robust to bad params", () => {
    const { query, hasCity } = readQuery("c=atlantis&d=999&m=13&g=aliens&l=hills,moon,hills&i=&t=boat&b=9", ids, jan);
    expect(hasCity).toBe(false);
    expect(query.originId).toBe("");
    expect(query.days).toBe(15);
    expect(query.month).toBe(12);
    expect(query.group).toBe("family");
    expect(query.landscapes).toEqual(["hills"]);
    expect(query.interests).toEqual([]);
    expect(query.modes).toEqual(["road", "train", "flight"]);
    expect(query.budget).toBe(3);
  });

  it("defaults the month to now and clamps days ≥ 1", () => {
    const { query } = readQuery("c=Chennai&d=0&d=-4", ids, jan);
    expect(query.originId).toBe("chennai");
    expect(query.month).toBe(1);
    expect(query.days).toBe(1); // first d wins, clamped to ≥ 1
  });

  it("reads flags", () => {
    const { query } = readQuery("c=delhi&o=0&h=1&lw=1&p=packed&t=train,flight&s=true", ids, jan);
    expect(query).toMatchObject({ overnightOK: false, hiddenGems: true, longWeekend: true, pace: "packed", modes: ["train", "flight"], seniors: true });
  });
});

describe("writeQuery", () => {
  it("writes only non-default params and round-trips", () => {
    const { query } = readQuery("c=bengaluru&d=3&m=1&g=friends&k=1&l=hills,beach&i=snow&t=road&o=0&b=2&h=1&lw=1&p=packed", ids, jan);
    const qs = writeQuery(query, jan);
    expect(qs).toBe("c=bengaluru&d=3&g=friends&k=1&l=hills,beach&i=snow&t=road&o=0&b=2&h=1&lw=1&p=packed");
    expect(readQuery(qs, ids, jan).query).toEqual(query);
  });

  it("keeps the month when it differs from now", () => {
    const { query } = readQuery("c=delhi&d=2&m=5", ids, jan);
    expect(writeQuery(query, jan)).toBe("c=delhi&d=2&m=5");
  });
});

describe("enum copies", () => {
  it("match the schema enums", () => {
    expect([...GROUPS]).toEqual([...SCHEMA_GROUPS]);
    expect([...LANDSCAPES]).toEqual([...SCHEMA_LANDSCAPES]);
    expect([...INTERESTS]).toEqual([...SCHEMA_INTERESTS]);
  });
});
