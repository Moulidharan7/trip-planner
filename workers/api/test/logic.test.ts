import { describe, expect, it } from "vitest";
import {
  CreatePollBody,
  ID_ALPHABET,
  LIMITS,
  POLL_ID_RE,
  VoteBody,
  allowOrigin,
  cleanText,
  hourBucket,
  parseOrigins,
  randomId,
  rank,
  sha256,
  tally,
  unknownOption,
  voterKey,
  winner,
  zodMessage,
} from "../src/logic";

const okPoll = { title: "Jan trip", creatorName: "Asha", options: ["coorg", "ooty"] };

describe("CreatePollBody", () => {
  it("accepts a minimal poll and trims text", () => {
    const r = CreatePollBody.parse({ ...okPoll, title: "  Jan   trip  " });
    expect(r.title).toBe("Jan trip");
  });

  it("accepts optional origin, days and month", () => {
    const r = CreatePollBody.parse({ ...okPoll, originId: "chennai", days: 3, month: 1 });
    expect(r).toMatchObject({ originId: "chennai", days: 3, month: 1 });
  });

  it.each([
    [{ ...okPoll, options: ["coorg"] }, "options"],
    [{ ...okPoll, options: ["a", "b", "c", "d", "e", "f"] }, "options"],
    [{ ...okPoll, options: ["coorg", "coorg"] }, "different"],
    [{ ...okPoll, options: ["coorg", "<script>"] }, "options.1"],
    [{ ...okPoll, title: "x".repeat(LIMITS.title + 1) }, "title"],
    [{ ...okPoll, title: "   " }, "title"],
    [{ ...okPoll, creatorName: "n".repeat(LIMITS.name + 1) }, "creatorName"],
    [{ ...okPoll, month: 13 }, "month"],
    [{ ...okPoll, days: 0 }, "days"],
    [{ ...okPoll, extra: 1 }, "extra"],
  ])("rejects %j", (input, hint) => {
    const r = CreatePollBody.safeParse(input);
    expect(r.success).toBe(false);
    if (!r.success) expect(zodMessage(r.error)).toContain(hint);
  });

  it("counts length after collapsing whitespace", () => {
    expect(CreatePollBody.safeParse({ ...okPoll, title: `${"a".repeat(40)}      ${"b".repeat(39)}` }).success).toBe(true);
  });
});

describe("VoteBody", () => {
  it("accepts up and down votes with a note", () => {
    const r = VoteBody.parse({ voterName: " Ravi ", votes: { coorg: 1, ooty: -1 }, note: "  either is fine " });
    expect(r).toEqual({ voterName: "Ravi", votes: { coorg: 1, ooty: -1 }, note: "either is fine" });
  });

  it.each([
    [{ voterName: "Ravi", votes: {} }, "at least one"],
    [{ voterName: "Ravi", votes: { coorg: 2 } }, "votes"],
    [{ voterName: "Ravi", votes: { coorg: 0 } }, "votes"],
    [{ voterName: "", votes: { coorg: 1 } }, "voterName"],
    [{ voterName: "Ravi", votes: { coorg: 1 }, note: "n".repeat(LIMITS.note + 1) }, "note"],
    [{ votes: { coorg: 1 } }, "voterName"],
  ])("rejects %j", (input, hint) => {
    const r = VoteBody.safeParse(input);
    expect(r.success).toBe(false);
    if (!r.success) expect(zodMessage(r.error)).toContain(hint);
  });
});

describe("text helpers", () => {
  it("cleanText strips control characters and collapses spaces", () => {
    expect(cleanText(" a\n\tb\u0000c  ")).toBe("a b c");
  });
  it("voterKey is case and space insensitive", () => {
    expect(voterKey("  Ravi  Kumar ")).toBe(voterKey("ravi kumar"));
  });
  it("unknownOption finds ids outside the poll", () => {
    expect(unknownOption({ coorg: 1 }, ["coorg", "ooty"])).toBeUndefined();
    expect(unknownOption({ coorg: 1, goa: -1 }, ["coorg", "ooty"])).toBe("goa");
  });
});

describe("ids and hashing", () => {
  it("randomId makes 10-char ids from the safe alphabet", () => {
    const ids = new Set(Array.from({ length: 500 }, () => randomId()));
    expect(ids.size).toBe(500);
    for (const id of ids) {
      expect(id).toMatch(POLL_ID_RE);
      for (const ch of id) expect(ID_ALPHABET).toContain(ch);
    }
  });
  it("POLL_ID_RE rejects look-alikes and wrong lengths", () => {
    expect(POLL_ID_RE.test("abcdefghil")).toBe(false); // l looks like 1
    expect(POLL_ID_RE.test("abcdefghO2")).toBe(false);
    expect(POLL_ID_RE.test("abc")).toBe(false);
    expect(POLL_ID_RE.test("abcdefghk2")).toBe(true);
  });
  it("sha256 is hex and stable", async () => {
    expect(await sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("hourBucket groups timestamps by hour", () => {
    expect(hourBucket(0)).toBe(0);
    expect(hourBucket(3_599_999)).toBe(0);
    expect(hourBucket(3_600_000)).toBe(1);
  });
});

describe("tally and winner", () => {
  const opts = ["coorg", "ooty", "wayanad"];

  it("counts up and down per option and ignores unknown ids", () => {
    const t = tally(opts, [{ coorg: 1, ooty: -1 }, { coorg: 1, goa: 1 }, { ooty: 1, wayanad: -1 }]);
    expect(t).toEqual({ coorg: { up: 2, down: 0 }, ooty: { up: 1, down: 1 }, wayanad: { up: 0, down: 1 } });
  });

  it("winner has the best up − down score", () => {
    const t = tally(opts, [{ coorg: 1, ooty: 1 }, { coorg: -1, ooty: 1 }, { wayanad: 1 }]);
    expect(winner(opts, t)).toBe("ooty");
    expect(rank(opts, t)).toEqual(["ooty", "wayanad", "coorg"]);
  });

  it("breaks score ties by more 👍", () => {
    const t = tally(opts, [{ coorg: 1 }, { ooty: 1 }, { ooty: 1 }, { ooty: -1 }]);
    // coorg 1-0 = 1, ooty 2-1 = 1 → ooty has more 👍
    expect(winner(opts, t)).toBe("ooty");
  });

  it("returns null with no votes, only 👎, or an exact tie", () => {
    expect(winner(opts, tally(opts, []))).toBeNull();
    expect(winner(opts, tally(opts, [{ coorg: -1 }]))).toBeNull();
    expect(winner(opts, tally(opts, [{ coorg: 1 }, { ooty: 1 }]))).toBeNull();
  });

  it("rank keeps creator order on exact ties", () => {
    expect(rank(opts, tally(opts, []))).toEqual(opts);
  });
});

describe("CORS origins", () => {
  it("parses a comma-separated list", () => {
    expect(parseOrigins(" http://localhost:4321/ , https://x.pages.dev,")).toEqual([
      "http://localhost:4321",
      "https://x.pages.dev",
    ]);
    expect(parseOrigins(undefined)).toEqual([]);
  });
  it("only echoes allowed origins", () => {
    const allowed = ["http://localhost:4321"];
    expect(allowOrigin("http://localhost:4321", allowed)).toBe("http://localhost:4321");
    expect(allowOrigin("https://evil.example", allowed)).toBeNull();
    expect(allowOrigin(undefined, allowed)).toBeNull();
  });
});
