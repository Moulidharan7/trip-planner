import { describe, expect, it } from "vitest";
import { parseQuery } from "../src/index.ts";
import { loadBundle } from "./helpers.ts";

const { cities } = loadBundle();
const p = (text: string) => parseQuery(text, cities);

describe("parseQuery – English", () => {
  it("full sentence", () => {
    expect(p("5 days family hills from Chennai in Jan")).toEqual({
      originId: "chennai",
      days: 5,
      month: 1,
      group: "family",
      landscapes: ["hills"],
    });
  });

  it("distance radius: 'within 100 km' → maxKm; no km = no radius", () => {
    expect(p("weekend from Bangalore within 100 km")).toMatchObject({ originId: "bengaluru", days: 2, maxKm: 100 });
    expect(p("day trip from Pune under 150kms").maxKm).toBe(150);
    expect(p("3 days hills from Chennai in Jan").maxKm).toBeUndefined();
  });

  it("aliases and full month names", () => {
    expect(p("beach trip from Bangalore in December for 4 days")).toMatchObject({
      originId: "bengaluru",
      month: 12,
      days: 4,
      landscapes: ["beach"],
    });
  });

  it("multi-word city names match on the first word", () => {
    expect(p("weekend getaway from delhi")).toMatchObject({ originId: "delhi", days: 2 });
  });

  it("weekend / long weekend / week / nights", () => {
    expect(p("weekend trip")).toMatchObject({ days: 2 });
    expect(p("long weekend from Pune")).toMatchObject({ days: 3, longWeekend: true, originId: "pune" });
    expect(p("a week in the mountains")).toMatchObject({ days: 7, landscapes: ["hills"] });
    expect(p("3 nights 4 days goa")).toMatchObject({ days: 4 });
    expect(p("2 nights in the hills")).toMatchObject({ days: 3 });
    expect(p("2 weeks holiday").days).toBe(14);
  });

  it("number words", () => {
    expect(p("three days with friends")).toMatchObject({ days: 3, group: "friends" });
  });

  it("couple and solo", () => {
    expect(p("honeymoon in feb")).toMatchObject({ group: "couple", month: 2 });
    expect(p("solo backpacking trip, cheap")).toMatchObject({ group: "solo", budget: 1 });
  });

  it("kids and seniors imply family", () => {
    expect(p("trip with kids and elderly parents")).toMatchObject({ kids: true, seniors: true, group: "family" });
  });

  it("interests", () => {
    const r = p("snow and trekking, maybe a temple, waterfalls and wildlife safari");
    expect(r.interests).toEqual(expect.arrayContaining(["snow", "trekking", "pilgrimage", "waterfalls", "wildlife"]));
  });

  it("'may' only as a month in context", () => {
    expect(p("we may go somewhere").month).toBeUndefined();
    expect(p("hills in May").month).toBe(5);
  });

  it("season words when no month is given", () => {
    expect(p("summer holidays with family").month).toBe(5);
    expect(p("christmas trip").month).toBe(12);
    expect(p("monsoon getaway in jul").month).toBe(7);
  });

  it("prefers the 'from' city over a destination-like city", () => {
    expect(p("trip to goa from pune").originId).toBe("pune");
    expect(p("trip to goa").originId).toBeUndefined();
  });

  it("hidden gems, road trip and pace", () => {
    expect(p("offbeat road trip, relaxed pace")).toMatchObject({ hiddenGems: true, modes: ["road"], pace: "relaxed" });
  });

  it("unknown text gives an empty object", () => {
    expect(p("hello there")).toEqual({});
  });
});

describe("parseQuery – Hinglish", () => {
  it("din, parivar, pahad, se", () => {
    expect(p("Mumbai se 3 din parivar ke saath pahad")).toMatchObject({
      originId: "mumbai",
      days: 3,
      group: "family",
      landscapes: ["hills"],
    });
  });

  it("dost, barf, bacche, buzurg", () => {
    expect(p("dosto ke saath barf dekhne")).toMatchObject({ group: "friends", interests: ["snow"] });
    expect(p("bacche aur buzurg ke saath samundar")).toMatchObject({ kids: true, seniors: true, landscapes: ["beach"] });
  });

  it("mandir, jharna, jungle, akela", () => {
    const r = p("akela jungle aur jharna, mandir bhi");
    expect(r.group).toBe("solo");
    expect(r.landscapes).toEqual(["forest"]);
    expect(r.interests).toEqual(expect.arrayContaining(["waterfalls", "pilgrimage"]));
  });

  it("number words before din", () => {
    expect(p("do din ka trip dilli se")).toMatchObject({ days: 2, originId: "delhi" });
  });
});

describe("parseQuery – Tanglish", () => {
  it("kudumbam, malai, naal, kovil", () => {
    expect(p("Chennai la irundhu 4 naal kudumbam malai kovil")).toMatchObject({
      originId: "chennai",
      days: 4,
      group: "family",
      landscapes: ["hills"],
      interests: ["pilgrimage"],
    });
  });

  it("nanbargal, kadal, kuzhandhai, aruvi, kaadu", () => {
    expect(p("nanbargal kooda kadal")).toMatchObject({ group: "friends", landscapes: ["beach"] });
    expect(p("kuzhandhaigal kooda aruvi and kaadu")).toMatchObject({ kids: true, interests: ["waterfalls"], landscapes: ["forest"] });
  });
});

describe("parseQuery – Devanagari / Tamil script", () => {
  it("पहाड़, परिवार, दिन", () => {
    expect(p("परिवार के साथ 3 दिन पहाड़")).toMatchObject({ group: "family", days: 3, landscapes: ["hills"] });
  });
  it("समुद्र, बर्फ, मंदिर", () => {
    const r = p("समुद्र या बर्फ, और मंदिर");
    expect(r.landscapes).toEqual(["beach"]);
    expect(r.interests).toEqual(expect.arrayContaining(["snow", "pilgrimage"]));
  });
  it("மலை, கடல், குடும்பம், நாள்", () => {
    expect(p("குடும்பம் 2 நாள் மலை")).toMatchObject({ group: "family", days: 2, landscapes: ["hills"] });
    expect(p("கடல் பயணம்").landscapes).toEqual(["beach"]);
  });
});
