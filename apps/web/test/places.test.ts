import { afterEach, describe, expect, it, vi } from "vitest";
import { areaName, inIndia, loadPlaces, nearestCity, nearestPlace, normName, placeContext, roundPoint, searchPlaces, toPlaces } from "../src/lib/places";

const places = toPlaces([
  ["Bengaluru", "KA", 12.977, 77.59, "t", ""],
  ["Chennai", "TN", 13.08, 80.281, "t", ""],
  ["Hosur", "TN", 12.733, 77.831, "t", ""],
  ["Anna Nagar", "TN", 13.088, 80.207, "s", "Ambattur"],
  ["Anna Nagar", "TN", 9.922, 78.148, "s", "Madurai"],
  ["Whitefield", "KA", 12.97, 77.75, "s", "Bengaluru"],
  ["Kalpetta", "KL", 11.61, 76.083, "t", ""],
  ["Mohali", "PB", 30.691, 76.711, "t", ""],
  ["Hosuru", "KA", 13.5, 77.1, "s", "Tumakuru"],
  ["Gowthulachhanna Nagar", "AP", 17.634, 83.1, "s", "Visakhapatnam"],
  ["Āmbūr", "TN", 12.79, 78.716, "t", ""],
  "junk",
  ["NoCoords", "KA", "x", 1, "t", ""],
]);

describe("toPlaces", () => {
  it("skips bad rows and normalises keys", () => {
    expect(places).toHaveLength(11);
    expect(places[3]).toMatchObject({ name: "Anna Nagar", kind: "s", near: "Ambattur", key: "anna nagar" });
    expect(places[0]!.near).toBe("");
  });
});

describe("normName", () => {
  it("is case-, accent- and punctuation-insensitive", () => {
    expect(normName("  Āmbūr ")).toBe("ambur");
    expect(normName("K.T. Jambanna  Nagara")).toBe("kt jambanna nagara");
  });
});

describe("searchPlaces", () => {
  it("prefix before word-prefix before substring; towns before suburbs; keeps list order", () => {
    expect(searchPlaces("hosur", places, 10).map((p) => p.name)).toEqual(["Hosur", "Hosuru"]);
    expect(searchPlaces("nagar", places, 10).map((p) => `${p.name}/${p.near}`)).toEqual([
      "Anna Nagar/Ambattur",
      "Anna Nagar/Madurai",
      "Gowthulachhanna Nagar/Visakhapatnam",
    ]);
    expect(searchPlaces("osu", places, 10).map((p) => p.name)).toEqual(["Hosur", "Hosuru"]);
  });

  it("finds whitef, kalpetta, mohali, accented names; respects the limit", () => {
    expect(searchPlaces("whitef", places)[0]?.name).toBe("Whitefield");
    expect(searchPlaces("KALPETTA", places)[0]?.name).toBe("Kalpetta");
    expect(searchPlaces("mohali", places)[0]?.name).toBe("Mohali");
    expect(searchPlaces("ambur", places)[0]?.name).toBe("Āmbūr");
    expect(searchPlaces("a", places, 2)).toHaveLength(2);
    expect(searchPlaces("  ", places)).toEqual([]);
    expect(searchPlaces("zzz", places)).toEqual([]);
  });
});

describe("nearestPlace / nearestCity", () => {
  it("labels a point with the nearest town or suburb within ~15 km", () => {
    expect(nearestPlace({ lat: 12.98, lng: 77.74 }, places)?.name).toBe("Whitefield");
    expect(nearestPlace({ lat: 13.09, lng: 80.2 }, places)?.name).toBe("Anna Nagar");
  });

  it("falls back to the nearest town far from everything", () => {
    // ~40 km from Whitefield-like suburbs: prefer a town for "Near …"
    const p = nearestPlace({ lat: 13.6, lng: 77.0 }, places);
    expect(p?.kind).toBe("t");
    expect(nearestPlace({ lat: 12, lng: 77 }, [])).toBeUndefined();
  });

  it("nearest curated city", () => {
    const cities = [
      { id: "bengaluru", lat: 12.97, lng: 77.59 },
      { id: "chennai", lat: 13.08, lng: 80.27 },
    ];
    expect(nearestCity({ lat: 12.733, lng: 77.831 }, cities)?.id).toBe("bengaluru"); // Hosur
    expect(nearestCity({ lat: 12.79, lng: 79.9 }, cities)?.id).toBe("chennai");
    expect(nearestCity({ lat: 1, lng: 1 }, [])).toBeUndefined();
  });
});

describe("labels and geometry helpers", () => {
  it("areaName / placeContext", () => {
    const wf = places.find((p) => p.name === "Whitefield")!;
    const hosur = places.find((p) => p.name === "Hosur")!;
    expect(areaName(wf)).toBe("Whitefield, Bengaluru");
    expect(areaName(hosur)).toBe("Hosur");
    expect(placeContext(wf)).toBe("Bengaluru, KA");
    expect(placeContext(hosur)).toBe("TN");
  });

  it("roundPoint keeps ~1 km; inIndia bbox", () => {
    expect(roundPoint({ lat: 12.971234, lng: 77.749876 })).toEqual({ lat: 12.97, lng: 77.75 });
    expect(roundPoint({ lat: 12.971634, lng: 77.749876 }, 3)).toEqual({ lat: 12.972, lng: 77.75 });
    expect(inIndia(12.97, 77.75)).toBe(true);
    expect(inIndia(11.62, 92.73)).toBe(true); // Port Blair
    expect(inIndia(51.5, -0.12)).toBe(false);
  });
});

describe("loadPlaces", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fetches once, and retries after a failure", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ ok: true, json: async () => ({ places: [["Hosur", "TN", 12.733, 77.831, "t", ""]] }) });
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadPlaces()).rejects.toThrow("offline");
    const a = await loadPlaces();
    const b = await loadPlaces();
    expect(a).toBe(b);
    expect(a[0]?.name).toBe("Hosur");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith("/data/places.json");
  });
});
