import { describe, expect, it } from "vitest";
import en from "../src/i18n/locales/en/packing.json";
import { isRainy, isSnowy, packingList, packingText, PACK_CATS, type PackDest, type PackInput } from "../src/lib/packing";

const coorg: PackDest = {
  id: "coorg", state: "KA", lng: 75.74, cat: ["hills", "forest"], interests: ["relax", "waterfalls"],
  stayAltitudeM: 1150, closures: [], highlights: [], remote: 0.5,
};
const goa: PackDest = {
  id: "goa", state: "GA", lng: 73.8, cat: ["beach"], interests: ["beach", "nightlife"],
  stayAltitudeM: 10, closures: [{ months: [6, 7, 8, 9], reason: "Monsoon – rough sea, swimming unsafe", hard: false }],
  highlights: [], remote: 0,
};
const leh: PackDest = {
  id: "leh", state: "LA", lng: 77.58, cat: ["hills", "desert"], interests: ["adventure", "heritage"],
  stayAltitudeM: 3500, closures: [], highlights: [], remote: 1, permits: "Inner Line Permit for Nubra",
};
const manali: PackDest = {
  id: "manali", state: "HP", lng: 77.19, cat: ["hills"], interests: ["snow", "adventure"],
  stayAltitudeM: 2050, closures: [], highlights: [{ months: [12, 1, 2], tag: "snow", text: "Snow at Solang" }], remote: 0,
};
const agra: PackDest = {
  id: "agra", state: "UP", lng: 78.0, cat: ["plains"], interests: ["heritage", "pilgrimage"],
  stayAltitudeM: 170, closures: [], highlights: [], remote: 0,
};

const base = (dest: PackDest, month: number, extra: Partial<PackInput> = {}): PackInput => ({
  dest, month, days: 3, group: "family", kids: false, seniors: false, ...extra,
});
const ids = (input: PackInput) => packingList(input).map((i) => i.id);

describe("packingList", () => {
  it("always has ID, tickets, cash, charger, medicines and clothes for the trip length", () => {
    const list = packingList(base(agra, 11, { days: 10 }));
    for (const id of ["id", "tickets", "cash", "charger", "meds", "walkingShoes"]) expect(list.map((i) => i.id)).toContain(id);
    expect(list.find((i) => i.id === "clothes")?.params).toEqual({ n: 7 }); // capped at a week
  });

  it("adds warm layers above 1,800 m and in a North-Indian winter, not in the south in summer", () => {
    expect(ids(base(manali, 5))).toEqual(expect.arrayContaining(["jacket", "layers"]));
    expect(ids(base(agra, 1))).toEqual(expect.arrayContaining(["jacket", "layers"]));
    expect(ids(base(agra, 4))).not.toContain("jacket");
    expect(ids(base(goa, 1))).not.toContain("jacket");
  });

  it("adds thermals and gloves for snow or very high stays, plus altitude advice", () => {
    expect(ids(base(manali, 1))).toEqual(expect.arrayContaining(["thermals", "gloves", "lipBalm"]));
    expect(ids(base(manali, 5))).not.toContain("thermals");
    const l = packingList(base(leh, 7));
    expect(l.map((i) => i.id)).toEqual(expect.arrayContaining(["thermals", "altitudeMeds", "sunscreen"]));
    expect(l.find((i) => i.id === "sunscreen")?.why).toBe("altitudeSun");
  });

  it("only a light sweater for mid-hills like Coorg", () => {
    const l = ids(base(coorg, 1));
    expect(l).toContain("sweater");
    expect(l).not.toContain("jacket");
  });

  it("adds rain gear in monsoon months and leech socks for the Western Ghats", () => {
    const l = ids(base(coorg, 7));
    expect(l).toEqual(expect.arrayContaining(["rainJacket", "dryBag", "umbrella", "leechSocks", "repellent"]));
    expect(ids(base(coorg, 1))).not.toContain("rainJacket");
    expect(ids(base(manali, 7))).not.toContain("leechSocks"); // rain yes, but not the Ghats
    expect(ids(base(manali, 7))).toContain("rainJacket");
    expect(ids(base(leh, 7))).not.toContain("rainJacket"); // rain shadow
  });

  it("adds beach items and sunscreen for beaches", () => {
    expect(ids(base(goa, 12))).toEqual(expect.arrayContaining(["swimwear", "flipFlops", "sunscreen", "hat"]));
  });

  it("adds permit copies and offline maps when permits are needed", () => {
    const l = packingList(base(leh, 7));
    expect(l.find((i) => i.id === "permits")?.cat).toBe("docs");
    expect(l.map((i) => i.id)).toContain("offlineMaps");
    expect(ids(base(coorg, 1))).not.toContain("permits");
  });

  it("adds motion-sickness tablets for hill roads and modest clothes for temples", () => {
    expect(ids(base(coorg, 1))).toContain("motion");
    expect(ids(base(goa, 1))).not.toContain("motion");
    expect(ids(base(agra, 1))).toContain("modest");
  });

  it("adds trekking shoes instead of walking shoes for adventure places", () => {
    const l = ids(base(manali, 5));
    expect(l).toContain("trekShoes");
    expect(l).not.toContain("walkingShoes");
  });

  it("adds kids and seniors items only when they come", () => {
    expect(packingList(base(coorg, 1)).some((i) => i.cat === "kids" || i.cat === "seniors")).toBe(false);
    const l = packingList(base(manali, 1, { kids: true, seniors: true }));
    expect(l.filter((i) => i.cat === "kids").map((i) => i.id)).toEqual(expect.arrayContaining(["kidsMeds", "snacks", "kidsWarm"]));
    expect(l.filter((i) => i.cat === "seniors").map((i) => i.id)).toEqual(expect.arrayContaining(["regularMeds", "prescriptions", "gripShoes"]));
  });

  it("adds a travel pillow for overnight journeys", () => {
    expect(ids(base(coorg, 1, { travel: { mode: "train", hours: 10, overnight: true } }))).toContain("travelPillow");
    expect(ids(base(coorg, 1, { travel: { mode: "road", hours: 4, overnight: false } }))).not.toContain("travelPillow");
  });

  it("returns unique ids sorted by category", () => {
    const l = packingList(base(goa, 7, { kids: true, seniors: true, days: 6 }));
    expect(new Set(l.map((i) => i.id)).size).toBe(l.length);
    const order = l.map((i) => PACK_CATS.indexOf(i.cat));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("has an English string for every item and reason any rule can produce", () => {
    const dict = en as Record<string, string>;
    const dests = [coorg, goa, leh, manali, agra];
    for (const dest of dests)
      for (let month = 1; month <= 12; month++)
        for (const item of packingList(base(dest, month, { kids: true, seniors: true, days: 7, travel: { mode: "train", hours: 12, overnight: true } }))) {
          expect(dict[`packing.item.${item.id}`], item.id).toBeTruthy();
          if (item.why) expect(dict[`packing.why.${item.why}`], item.why).toBeTruthy();
        }
  });
});

describe("season helpers", () => {
  it("detects rain from curated closures, SW and NE monsoon", () => {
    expect(isRainy(goa, 8)).toBe(true);
    expect(isRainy({ ...agra, state: "TN", lng: 80.2 }, 11)).toBe(true);
    expect(isRainy(agra, 11)).toBe(false);
    expect(isRainy(leh, 8)).toBe(false);
  });
  it("detects snow from highlights", () => {
    expect(isSnowy(manali, 1)).toBe(true);
    expect(isSnowy(manali, 6)).toBe(false);
  });
});

describe("packingText", () => {
  it("groups by category with ticks", () => {
    const items = packingList(base(goa, 12));
    const text = packingText("Packing *list*", items, new Set(["id"]), (i) => i.id, (c) => c.toUpperCase());
    expect(text.startsWith("*Packing list*\n\n*DOCS*\n✅ id\n⬜ tickets")).toBe(true);
    expect(text).toContain("*HEALTH*");
    expect(text).not.toContain("*KIDS*");
  });
});
