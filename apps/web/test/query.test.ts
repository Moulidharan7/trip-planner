import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GROUPS as SCHEMA_GROUPS, INTERESTS as SCHEMA_INTERESTS, LANDSCAPES as SCHEMA_LANDSCAPES } from "@kc/schema";
import {
  applyOrigin,
  cleanLabel,
  cleanRadius,
  GROUPS,
  INTERESTS,
  LANDSCAPES,
  readQuery,
  rememberedPlace,
  rememberOrigin,
  withRememberedOrigin,
  writeQuery,
} from "../src/lib/query";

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

describe("origin place params (at / n / me)", () => {
  it("old links without at/n/me work exactly as before", () => {
    const r = readQuery("c=bengaluru&d=3", ids, jan);
    expect(r.place).toBeUndefined();
    expect(r.query.originPoint).toBeUndefined();
    expect(writeQuery(r.query, jan)).toBe("c=bengaluru&d=3");
  });

  it("reads a picked town and round-trips it", () => {
    const r = readQuery("c=bengaluru&d=2&at=12.97,77.75&n=Whitefield", ids, jan);
    expect(r.query.originId).toBe("bengaluru");
    expect(r.query.originPoint).toEqual({ lat: 12.97, lng: 77.75 });
    expect(r.place).toEqual({ label: "Whitefield", lat: 12.97, lng: 77.75, me: false });
    const qs = writeQuery(r.query, jan, r.place);
    expect(qs).toBe("c=bengaluru&at=12.97,77.75&n=Whitefield&d=2");
    expect(readQuery(qs, ids, jan)).toEqual(r);
  });

  it("rounds GPS points to 2 decimals on read and write", () => {
    const r = readQuery("c=bengaluru&at=12.97123,77.74987&n=Whitefield%2C%20Bengaluru&me=1", ids, jan);
    expect(r.place).toEqual({ label: "Whitefield, Bengaluru", lat: 12.97, lng: 77.75, me: true });
    const exact = applyOrigin(r.query, "bengaluru", { label: "x", lat: 12.971234, lng: 77.749876, me: true });
    expect(writeQuery(exact, jan, { label: "Whitefield, Bengaluru", me: true })).toBe("c=bengaluru&at=12.97,77.75&n=Whitefield,+Bengaluru&me=1&d=3");
  });

  it("town points keep 3 decimals at most", () => {
    const r = readQuery("c=chennai&at=13.08812,80.20745&n=Anna Nagar", ids, jan);
    expect(r.place).toMatchObject({ lat: 13.088, lng: 80.207, label: "Anna Nagar" });
  });

  it("ignores invalid or foreign points", () => {
    for (const at of ["", "abc", "12.9", "51.5,-0.12", "12.9,77.5,1", "NaN,77", "12.9;77.5", "1e1,77"]) {
      const r = readQuery(`c=bengaluru&at=${at}&n=X`, ids, jan);
      expect(r.place, at).toBeUndefined();
      expect(r.query.originPoint, at).toBeUndefined();
    }
  });

  it("needs a known city (c) for a point", () => {
    const r = readQuery("c=atlantis&at=12.97,77.75&n=Whitefield", ids, jan);
    expect(r.hasCity).toBe(false);
    expect(r.place).toBeUndefined();
  });

  it("cleans labels: no markup, short, single-spaced", () => {
    expect(cleanLabel('<img src=x onerror="alert(1)">Hosur<script>x</script>')).toBe("Hosurx");
    expect(cleanLabel("  Anna   Nagar \n West ")).toBe("Anna Nagar West");
    expect(cleanLabel("a".repeat(100))).toHaveLength(60);
    expect(readQuery("c=bengaluru&at=12.73,77.83&n=%3Cb%3EHosur%3C%2Fb%3E", ids, jan).place?.label).toBe("Hosur");
    expect(readQuery("c=bengaluru&at=12.73,77.83", ids, jan).place?.label).toBe("");
  });

  it("writes no point params without originPoint, and no n when the label is empty", () => {
    const { query } = readQuery("c=delhi&d=2", ids, jan);
    expect(writeQuery(query, jan, { label: "Ignored", me: true })).toBe("c=delhi&d=2");
    const q = applyOrigin(query, "delhi", { label: "", lat: 28.61, lng: 77.2, me: false });
    expect(writeQuery(q, jan, { label: "", me: false })).toBe("c=delhi&at=28.61,77.2&d=2");
  });

  it("applyOrigin sets and clears originPoint", () => {
    const { query } = readQuery("c=delhi", ids, jan);
    const withPt = applyOrigin(query, "delhi", { label: "Noida", lat: 28.57, lng: 77.32, me: false });
    expect(withPt.originPoint).toEqual({ lat: 28.57, lng: 77.32 });
    const cleared = applyOrigin(withPt, "chennai", null);
    expect(cleared.originId).toBe("chennai");
    expect("originPoint" in cleared).toBe(false);
  });
});

describe("remembered origin (kc.city + kc.place)", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("stores a GPS place rounded, and restores it when the URL has no city", () => {
    rememberOrigin("bengaluru", { label: "Whitefield, Bengaluru", lat: 12.971234, lng: 77.749876, me: true });
    expect(store.get("kc.city")).toBe("bengaluru");
    expect(JSON.parse(store.get("kc.place")!)).toEqual({ c: "bengaluru", label: "Whitefield, Bengaluru", lat: 12.97, lng: 77.75, me: true });
    const r = withRememberedOrigin(readQuery("d=2", ids, jan), ids);
    expect(r.hasCity).toBe(true);
    expect(r.query.originId).toBe("bengaluru");
    expect(r.query.originPoint).toEqual({ lat: 12.97, lng: 77.75 });
    expect(r.place).toEqual({ label: "Whitefield, Bengaluru", lat: 12.97, lng: 77.75, me: true });
  });

  it("a plain city clears kc.place; old kc.city-only storage still works", () => {
    rememberOrigin("chennai", { label: "Anna Nagar", lat: 13.088, lng: 80.207, me: false });
    rememberOrigin("chennai", null);
    expect(store.has("kc.place")).toBe(false);
    const r = withRememberedOrigin(readQuery("", ids, jan), ids);
    expect(r).toMatchObject({ hasCity: true, query: { originId: "chennai" } });
    expect(r.place).toBeUndefined();
  });

  it("ignores kc.place of another city (kc.city changed elsewhere) and junk", () => {
    rememberOrigin("chennai", { label: "Anna Nagar", lat: 13.088, lng: 80.207, me: false });
    store.set("kc.city", "delhi");
    expect(withRememberedOrigin(readQuery("", ids, jan), ids).place).toBeUndefined();
    store.set("kc.place", "{not json");
    expect(rememberedPlace("delhi")).toBeUndefined();
    store.set("kc.place", JSON.stringify({ c: "delhi", label: "x", lat: 51.5, lng: 0 }));
    expect(rememberedPlace("delhi")).toBeUndefined();
  });

  it("a city in the URL wins over storage", () => {
    rememberOrigin("bengaluru", { label: "Whitefield", lat: 12.97, lng: 77.75, me: false });
    const r = withRememberedOrigin(readQuery("c=delhi", ids, jan), ids);
    expect(r.query.originId).toBe("delhi");
    expect(r.place).toBeUndefined();
  });
});

describe("distance radius (r)", () => {
  it("round-trips r through the URL and snaps to 50 km stops", () => {
    const { query } = readQuery("c=bengaluru&d=2&r=100", ids, jan);
    expect(query.maxKm).toBe(100);
    expect(writeQuery(query, jan)).toContain("r=100");
    expect(readQuery("c=bengaluru&r=120", ids, jan).query.maxKm).toBe(100);
    expect(readQuery("c=bengaluru&r=10", ids, jan).query.maxKm).toBe(50);
  });

  it("missing, junk or beyond-max radius means any distance (no r written)", () => {
    for (const r of ["", "abc", "0", "-50", "5000"]) expect(readQuery(`c=bengaluru&r=${r}`, ids, jan).query.maxKm).toBeUndefined();
    expect(writeQuery(readQuery("c=bengaluru", ids, jan).query, jan)).not.toContain("r=");
    expect(cleanRadius(undefined)).toBeUndefined();
    expect(cleanRadius(1000)).toBe(1000);
    expect(cleanRadius(1050)).toBeUndefined();
  });
});
