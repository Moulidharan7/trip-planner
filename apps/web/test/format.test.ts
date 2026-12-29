import { describe, expect, it } from "vitest";
import type { Result, TravelEstimate } from "@kc/schema";
import { fmtHours, langHref, makeT, msgText, thumbUrl, travelBand, travelLine } from "../src/lib/format";

const road = (hours: number, overnight = false): TravelEstimate => ({ mode: "road", hours, km: hours * 50, overnight, dayCost: 1 });
const train = (hours: number, overnight = true): TravelEstimate => ({ mode: "train", hours, km: hours * 60, overnight, dayCost: 0.25 });
const flight = (hours: number): TravelEstimate => ({ mode: "flight", hours, km: hours * 300, overnight: false, dayCost: 0.5 });
const r = (travel: TravelEstimate, options = [travel]): Pick<Result, "travel" | "options"> => ({ travel, options });

describe("thumbUrl", () => {
  it("rewrites the width of Commons thumb URLs and drops tracking params", () => {
    expect(
      thumbUrl("https://upload.wikimedia.org/wikipedia/commons/thumb/d/db/Ooty_lake.jpg/1280px-Ooty_lake.jpg?utm_source=x"),
    ).toBe("https://upload.wikimedia.org/wikipedia/commons/thumb/d/db/Ooty_lake.jpg/330px-Ooty_lake.jpg");
  });
  it("builds a thumb URL from an original file URL", () => {
    expect(thumbUrl("https://upload.wikimedia.org/wikipedia/commons/b/b0/Araku-valley.jpg?utm_source=x", 960)).toBe(
      "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b0/Araku-valley.jpg/960px-Araku-valley.jpg",
    );
  });
  it("handles missing photos", () => expect(thumbUrl(undefined)).toBeUndefined());
});

describe("travel", () => {
  it("bands by best option", () => {
    expect(travelBand(r(road(3.5)))).toBe("4h");
    expect(travelBand(r(road(7)))).toBe("8h");
    expect(travelBand(r(train(11)))).toBe("overnight");
    expect(travelBand(r(road(14), [road(14), train(13, false)]))).toBe("far");
  });
  it("gives flights their own band, whatever the hours", () => {
    expect(travelBand(r(flight(6), [flight(6), road(20)]))).toBe("flight");
    expect(travelBand(r(flight(3.5)))).toBe("flight");
    expect(travelBand(r(flight(9), [flight(9), train(14)]))).toBe("flight");
    // a flight that is only an alternative does not change the band
    expect(travelBand(r(road(6), [road(6), flight(4)]))).toBe("8h");
  });
  it("formats a travel line with an overnight alternative", () => {
    const t = makeT({
      "results.travel.road": "~{h} h drive",
      "results.overnight": "overnight",
      "results.overnightPossible.train": "overnight train possible",
    });
    const best = road(5.2);
    expect(travelLine(t, r(best, [best, train(9)]))).toBe("~5 h drive · overnight train possible");
    expect(fmtHours(12.4)).toBe("12");
    expect(fmtHours(1.3)).toBe("1.5");
  });
});

describe("msgText", () => {
  const dict = { "reason.season.best": "{month} में बढ़िया", "month.1": "जन", "finder.group.family": "परिवार", "reason.groupFit": "{group} के लिए" };
  it("translates codes and enum params", () => {
    expect(msgText(dict, "hi", { code: "reason.season.best", params: { month: 1 } })).toBe("जन में बढ़िया");
    expect(msgText(dict, "hi", { code: "reason.groupFit", params: { group: "family" } })).toBe("परिवार के लिए");
  });
  it("never shows raw dotted codes", () => {
    expect(msgText({}, "en", { code: "warn.someNewThing", params: { n: 2 } })).toBe("some new thing: 2");
  });
});

describe("langHref", () => {
  it("prefixes non-English paths", () => {
    expect(langHref("/", "en")).toBe("/");
    expect(langHref("/", "hi")).toBe("/hi");
    expect(langHref("/d/ooty", "ta")).toBe("/ta/d/ooty");
  });
});
