import { describe, expect, it } from "vitest";
import {
  EmailStartBody,
  FeedbackBody,
  PrefsData,
  SavedData,
  b64url,
  checkGoogleClaims,
  decodeJwtPayload,
  deviceLabel,
  fromB64url,
  isSitePath,
  langPath,
  magicLinkEmail,
  newToken,
  originAllowed,
  pkceChallenge,
  safeEqual,
  sanitizeNext,
  TOKEN_RE,
} from "../src/auth/core";
import { fakeJwt } from "./helpers/worker";

describe("sanitizeNext (no open redirect)", () => {
  it.each([
    ["/", "/"],
    ["/hi/d/ooty?c=chennai&d=3", "/hi/d/ooty?c=chennai&d=3"],
    ["/saved#top", "/saved#top"],
    ["/account", "/account"],
  ])("keeps same-site path %s", (input, out) => expect(sanitizeNext(input)).toBe(out));

  it.each([
    [undefined],
    [null],
    [""],
    ["https://evil.example/"],
    ["//evil.example/x"],
    ["/\\evil.example"],
    ["\\\\evil.example"],
    ["javascript:alert(1)"],
    ["/%0d%0aSet-Cookie:x"],
    ["/ok\nLocation: https://evil.example"],
    ["/api/me"],
    ["/api"],
    ["evil"],
    ["/" + "a".repeat(400)],
  ])("rejects %s", (input) => {
    const out = sanitizeNext(input as string | null | undefined);
    expect(out.startsWith("/")).toBe(true);
    expect(out.startsWith("//")).toBe(false);
    expect(out === "/" || !out.includes("\n")).toBe(true);
    if (input !== "/%0d%0aSet-Cookie:x") expect(out).toBe("/");
  });

  it("isSitePath is strict", () => {
    expect(isSitePath("/d/ooty?c=chennai")).toBe(true);
    expect(isSitePath("//x")).toBe(false);
    expect(isSitePath("https://x")).toBe(false);
    expect(isSitePath("/api/me")).toBe(false);
    expect(isSitePath("/a b")).toBe(false);
  });

  it("langPath prefixes non-English", () => {
    expect(langPath("/signin", "en")).toBe("/signin");
    expect(langPath("/signin", "hi")).toBe("/hi/signin");
    expect(langPath("/", "ta")).toBe("/ta");
  });
});

describe("originAllowed (CSRF)", () => {
  const url = "https://trippick.example/api/auth/logout";
  it("allows same origin and configured dev origins", () => {
    expect(originAllowed("https://trippick.example", url, [])).toBe(true);
    expect(originAllowed("http://localhost:4321", url, ["http://localhost:4321"])).toBe(true);
  });
  it("blocks other origins and opaque origins", () => {
    expect(originAllowed("https://evil.example", url, ["http://localhost:4321"])).toBe(false);
    expect(originAllowed("null", url, [])).toBe(false);
    expect(originAllowed("https://trippick.example.evil.example", url, [])).toBe(false);
  });
  it("without Origin only accepts Sec-Fetch-Site: same-origin", () => {
    expect(originAllowed(undefined, url, [])).toBe(false);
    expect(originAllowed(undefined, url, [], "cross-site")).toBe(false);
    expect(originAllowed(undefined, url, [], "same-origin")).toBe(true);
  });
});

describe("tokens", () => {
  it("newToken is base64url and random", () => {
    const a = newToken();
    expect(a).toMatch(TOKEN_RE);
    expect(a).toHaveLength(43);
    expect(newToken()).not.toBe(a);
  });
  it("b64url round-trips", () => {
    const bytes = new Uint8Array([0, 1, 250, 251, 252, 253, 254, 255]);
    expect([...fromB64url(b64url(bytes))]).toEqual([...bytes]);
  });
  it("PKCE S256 matches the RFC 7636 example", async () => {
    expect(await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });
  it("safeEqual", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("Google id_token claims", () => {
  const now = Date.UTC(2027, 0, 1);
  const good = {
    iss: "https://accounts.google.com",
    aud: "client-123",
    exp: now / 1000 + 600,
    sub: "1234567890",
    email: "Asha@Example.com",
    email_verified: true,
    name: "Asha  K",
    picture: "https://lh3.googleusercontent.com/a/x",
  };
  it("accepts valid claims and normalises email/name", () => {
    expect(checkGoogleClaims(decodeJwtPayload(fakeJwt(good)), "client-123", now)).toEqual({
      sub: "1234567890",
      email: "asha@example.com",
      name: "Asha K",
      picture: "https://lh3.googleusercontent.com/a/x",
    });
  });
  it.each([
    [{ iss: "https://evil.example" }],
    [{ aud: "other-client" }],
    [{ exp: now / 1000 - 1 }],
    [{ email_verified: false }],
    [{ email: undefined }],
    [{ sub: "" }],
  ])("rejects %o", (patch) => {
    expect(checkGoogleClaims(decodeJwtPayload(fakeJwt({ ...good, ...patch })), "client-123", now)).toBeNull();
  });
  it("drops non-https pictures and survives garbage", () => {
    expect(checkGoogleClaims({ ...good, picture: "http://x" }, "client-123", now)?.picture).toBeUndefined();
    expect(decodeJwtPayload("not-a-jwt")).toBeNull();
    expect(decodeJwtPayload("a.%%%.c")).toBeNull();
  });
});

describe("request/data validation", () => {
  it("normalises email and rejects junk", () => {
    expect(EmailStartBody.parse({ email: "  Asha@Example.COM " }).email).toBe("asha@example.com");
    expect(EmailStartBody.safeParse({ email: "not-an-email" }).success).toBe(false);
    expect(EmailStartBody.safeParse({ email: "a@b.co", extra: 1 }).success).toBe(false);
  });

  const trip = { id: "ooty", name: "Ooty", state: "Tamil Nadu", url: "/d/ooty?c=chennai&d=3", savedAt: 1700000000000 };
  it("accepts saved trips with tombstones", () => {
    const r = SavedData.parse({ items: [trip, { ...trip, id: "coorg", photo: "https://upload.wikimedia.org/x.jpg" }] });
    expect(r.items).toHaveLength(2);
    expect(r.removed).toEqual({});
  });
  it.each([
    [{ items: [{ ...trip, url: "https://evil.example/" }] }],
    [{ items: [{ ...trip, url: "//evil.example" }] }],
    [{ items: [{ ...trip, id: "<script>" }] }],
    [{ items: [{ ...trip, photo: "javascript:alert(1)" }] }],
    [{ items: Array.from({ length: 201 }, (_, i) => ({ ...trip, id: `t${i}` })) }],
    [{ items: "nope" }],
  ])("rejects bad saved data %#", (data) => expect(SavedData.safeParse(data).success).toBe(false));

  it("prefs: city, place in India, language", () => {
    expect(PrefsData.parse({ city: "bengaluru", place: { label: "Whitefield", lat: 12.97, lng: 77.75 }, lang: "ta" })).toBeTruthy();
    expect(PrefsData.safeParse({ place: { label: "Paris", lat: 48.85, lng: 2.35 } }).success).toBe(false);
    expect(PrefsData.safeParse({ lang: "fr" }).success).toBe(false);
  });

  it("feedback: trims, caps length, sanitises page", () => {
    const r = FeedbackBody.parse({ kind: "data", message: "  Ooty road closed  ", page: "https://evil.example/x" });
    expect(r.message).toBe("Ooty road closed");
    expect(r.page).toBe("/");
    expect(FeedbackBody.safeParse({ kind: "spam", message: "hello" }).success).toBe(false);
    expect(FeedbackBody.safeParse({ kind: "bug", message: "x".repeat(2001) }).success).toBe(false);
    expect(FeedbackBody.safeParse({ kind: "bug", message: "  " }).success).toBe(false);
  });
});

describe("misc", () => {
  it("deviceLabel is coarse", () => {
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")).toBe(
      "Chrome on Android",
    );
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe(
      "Safari on iOS",
    );
    expect(deviceLabel(undefined)).toBe("Unknown device");
  });
  it("magic-link email is localised and escapes the link", () => {
    const m = magicLinkEmail('https://x.example/api/auth/email/verify?token=abc"<b>', "hi");
    expect(m.subject).toContain("Trippick");
    expect(m.text).toContain("15");
    expect(m.html).not.toContain('"<b>');
    expect(m.html).toContain("&quot;&lt;b&gt;");
    expect(magicLinkEmail("https://x", "ta").subject).toContain("Trippick");
  });
});
