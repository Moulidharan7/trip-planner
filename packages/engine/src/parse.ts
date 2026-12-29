/**
 * Rule-based natural-language query parser (no AI): English + common Hinglish / Tanglish words
 * and a few Devanagari / Tamil words. Returns only the fields it recognised.
 */
import type { City, Group, Interest, Landscape, Month, Query } from "@kc/schema";

type Rule<T> = [T, RegExp];

/** Latin-script word(s) with word boundaries; non-Latin words are matched as plain substrings. */
const W = (...words: string[]) => new RegExp(`\\b(?:${words.join("|")})\\b`, "i");
const U = (...words: string[]) => new RegExp(words.join("|"));

const GROUPS: Rule<Group>[] = [
  ["family", W("family", "families", "fam", "parivar", "parivaar", "kudumbam", "kudumba\\w*", "gharwal\\w*")],
  ["family", U("परिवार", "குடும்ப")],
  ["friends", W("friends?", "dosto?", "doston", "yaar", "yaaron", "gang", "buddies", "nanbargal", "nanbanga", "nanban", "machas?")],
  ["friends", U("दोस्त", "நண்பர்")],
  ["couple", W("couples?", "honeymoon", "wife", "husband", "partner", "girlfriend", "boyfriend", "gf", "bf", "anniversary", "romantic")],
  ["couple", U("हनीमून", "ஜோடி")],
  ["solo", W("solo", "alone", "akela", "akele", "myself", "by myself", "thaniya", "thaniyaa")],
  ["solo", U("अकेला", "अकेले", "தனியாக")],
];

const KIDS = [W("kids?", "children", "child", "toddlers?", "baby", "babies", "bacche", "bachche", "bacchon", "bachon", "baccho", "bachhe", "kuzhandhai\\w*", "kuzhanthai\\w*", "pillaigal"), U("बच्चे", "बच्चों", "குழந்தை")];
const SENIORS = [W("parents", "elderly", "old parents", "seniors?", "senior citizens?", "grand ?parents", "grandma", "grandpa", "buzurg", "maa baap", "mummy papa", "amma appa", "periyavanga", "thatha", "paati"), U("बुजुर्ग", "माता पिता", "தாத்தா", "பாட்டி", "பெற்றோர்")];

const LANDSCAPES: Rule<Landscape>[] = [
  ["hills", W("hills?", "hill ?stations?", "mountains?", "pahad\\w*", "pahaad\\w*", "parvat", "malai", "malaigal", "ghats?")],
  ["hills", U("पहाड़", "पहाड", "पर्वत", "மலை")],
  ["beach", W("beach(?:es)?", "sea", "seaside", "coast", "coastal", "samundar", "samudra", "samandar", "kadal", "kadalkarai", "beech")],
  ["beach", U("समुद्र", "समंदर", "கடல்", "கடற்கரை")],
  ["forest", W("forests?", "jungles?", "jangal", "kaadu", "kadu", "woods")],
  ["forest", U("जंगल", "காடு")],
  ["desert", W("deserts?", "registan", "rann", "sand dunes?", "dunes")],
  ["desert", U("रेगिस्तान", "मरुस्थल", "பாலைவன")],
  ["backwaters", W("backwaters?", "houseboats?", "kayal")],
  ["backwaters", U("காயல்")],
];

const INTERESTS: Rule<Interest>[] = [
  ["snow", W("snow", "snowfall", "barf", "baraf", "barfbari", "skiing", "ski")],
  ["snow", U("बर्फ", "பனி")],
  ["pilgrimage", W("temples?", "mandir", "mandirs", "kovil", "koil", "pilgrimage", "tirth", "teerth", "yatra", "darshan", "dham", "jyotirlinga")],
  ["pilgrimage", U("मंदिर", "तीर्थ", "கோவில்", "கோயில்")],
  ["wildlife", W("safari", "wildlife", "animals", "tigers?", "elephants?", "national parks?", "jungle safari")],
  ["wildlife", U("सफारी", "வனவிலங்கு")],
  ["waterfalls", W("waterfalls?", "falls", "jharna", "jharne", "aruvi", "arivi")],
  ["waterfalls", U("झरना", "झरने", "அருவி")],
  ["trekking", W("treks?", "trekking", "hikes?", "hiking", "trail")],
  ["food", W("food", "foodie", "khana", "khaana", "saapadu", "sappadu", "cuisine")],
  ["heritage", W("heritage", "history", "historical", "forts?", "palaces?", "kila", "qila", "monuments?")],
  ["adventure", W("adventure", "rafting", "paragliding", "bungee", "camping", "scuba", "zipline")],
  ["nightlife", W("nightlife", "party", "parties", "pubs?", "clubs?")],
  ["relax", W("relax", "relaxing", "peaceful", "chill", "calm", "sukoon", "aaram", "quiet")],
];

const MONTHS: [Month, RegExp][] = [
  [1, W("jan", "january", "janvari", "janavari")],
  [2, W("feb", "february", "farvari", "pharvari")],
  [3, W("mar", "march")],
  [4, W("apr", "april")],
  [5, /\b(?:in|during|mid|end of|early|late)\s+may\b|\bmay\s+(?:month|mein|me|la|il)\b/i],
  [6, W("jun", "june")],
  [7, W("jul", "july", "julai")],
  [8, W("aug", "august", "agast")],
  [9, W("sep", "sept", "september", "sitambar")],
  [10, W("oct", "october", "aktubar")],
  [11, W("nov", "november", "navambar")],
  [12, W("dec", "december", "disambar", "christmas", "xmas", "new year")],
];
/** Season words – only used when no explicit month is given. */
const SEASON_MONTHS: [Month, RegExp][] = [
  [5, W("summer", "summer holidays?", "summer vacation", "garmi", "garmiyon")],
  [7, W("monsoon", "rainy season", "baarish", "barish", "mazhai")],
  [12, W("winter", "sardi", "sardiyon")],
  [1, W("pongal", "sankranti")],
];

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, che: 6, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
  oru: 1, onnu: 1, rendu: 2, irandu: 2, moonu: 3, moondru: 3, naalu: 4, anju: 5, aaru: 6, ezhu: 7, ettu: 8,
};
const NUM = `(\\d{1,2}|${Object.keys(NUMBER_WORDS).join("|")})`;
const DAY_UNIT = "(?:days?|din|dino|dinon|naal|naatkal|naatkalukku|d)";
const toNum = (s: string) => (/^\d+$/.test(s) ? Number(s) : (NUMBER_WORDS[s.toLowerCase()] ?? NaN));

const MAX_DAYS = 15;
const clampDays = (d: number) => Math.min(MAX_DAYS, Math.max(1, Math.round(d)));

function parseDays(t: string): { days?: number; longWeekend?: boolean } {
  let m = t.match(new RegExp(`\\b${NUM}\\s*-?\\s*${DAY_UNIT}\\b`, "i")) ?? t.match(/(\d{1,2})\s*(?:दिन|நாள்)/);
  if (m) return { days: clampDays(toNum(m[1]!)) };
  m = t.match(new RegExp(`\\b${NUM}\\s*-?\\s*(?:nights?|raat|raatein)\\b`, "i"));
  if (m) return { days: clampDays(toNum(m[1]!) + 1) };
  m = t.match(new RegExp(`\\b${NUM}\\s*-?\\s*(?:weeks?|hafte?|hafta)\\b`, "i"));
  if (m) return { days: clampDays(toNum(m[1]!) * 7) };
  if (/\blong\s*weekend\b/i.test(t)) return { days: 3, longWeekend: true };
  if (/\b(?:a\s+)?(?:week|hafta|hafte)\b/i.test(t)) return { days: 7 };
  if (/\bweekend\b/i.test(t)) return { days: 2 };
  if (/\bday\s*trip\b/i.test(t)) return { days: 1 };
  return {};
}

interface CityHit {
  city: City;
  start: number;
  end: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** City names to look for: full name, name without "(…)", first word of multi-word names, aliases. */
function cityTerms(c: City): string[] {
  const name = c.name.toLowerCase();
  const plain = name.replace(/\s*\(.*?\)\s*/g, " ").trim();
  const terms = new Set([name, plain, ...c.aliases.map((a) => a.toLowerCase())]);
  const first = plain.split(/\s+/)[0]!;
  if (plain.includes(" ") && first.length >= 4) terms.add(first);
  const inParens = name.match(/\((.+?)\)/)?.[1];
  if (inParens) terms.add(inParens);
  return [...terms].filter((x) => x.length >= 3);
}

function findOrigin(t: string, cities: City[]): City | undefined {
  const hits: CityHit[] = [];
  for (const c of cities) {
    for (const term of cityTerms(c)) {
      const re = new RegExp(`\\b${escapeRe(term)}\\b`, "gi");
      for (const m of t.matchAll(re)) hits.push({ city: c, start: m.index!, end: m.index! + m[0].length });
    }
  }
  if (!hits.length) return undefined;
  const before = (h: CityHit) => t.slice(Math.max(0, h.start - 12), h.start).toLowerCase();
  const after = (h: CityHit) => t.slice(h.end, h.end + 14).toLowerCase();
  const isFrom = (h: CityHit) =>
    /\b(?:from|frm|starting|start)\s+$/.test(before(h)) ||
    /^\s*(?:se|sey|say|lerundhu|lernthu|lendhu|ilirundhu|irundhu|la irundhu|-?la irundhu)\b/.test(after(h)) ||
    /^\s*(?:से|ல் இருந்து|இருந்து)/.test(after(h));
  const isTo = (h: CityHit) => /\b(?:to|towards|visit|visiting|in)\s+$/.test(before(h)) || /^\s*(?:trip|jaana|jana|ko|ku|poganum|ponum)\b/.test(after(h));
  return (hits.find(isFrom) ?? hits.find((h) => !isTo(h)))?.city;
}

/** Parse free text like "5 days family hills from Chennai in Jan". */
export function parseText(text: string, cities: City[]): Partial<Query> {
  const t = ` ${text.normalize("NFC").replace(/\s+/g, " ")} `;
  const q: Partial<Query> = {};

  const city = findOrigin(t, cities);
  if (city) q.originId = city.id;

  const d = parseDays(t);
  if (d.days !== undefined) q.days = d.days;
  if (d.longWeekend) q.longWeekend = true;

  const month = MONTHS.find(([, re]) => re.test(t))?.[0] ?? SEASON_MONTHS.find(([, re]) => re.test(t))?.[0];
  if (month) q.month = month;

  const group = GROUPS.find(([, re]) => re.test(t))?.[0];
  if (KIDS.some((re) => re.test(t))) q.kids = true;
  if (SENIORS.some((re) => re.test(t))) q.seniors = true;
  if (group) q.group = group;
  else if (q.kids || q.seniors) q.group = "family";

  const landscapes = [...new Set(LANDSCAPES.filter(([, re]) => re.test(t)).map(([l]) => l))];
  if (landscapes.length) q.landscapes = landscapes;
  const interests = [...new Set(INTERESTS.filter(([, re]) => re.test(t)).map(([i]) => i))];
  if (interests.length) q.interests = interests;

  if (/\b(?:hidden gems?|offbeat|off-beat|less crowded|less known|lesser known|unexplored|no crowds?)\b/i.test(t)) q.hiddenGems = true;
  if (/\b(?:budget|cheap|sasta|low cost|backpack\w*)\b/i.test(t)) q.budget = 1;
  else if (/\b(?:luxury|premium|5 star|five star)\b/i.test(t)) q.budget = 3;
  if (/\b(?:road ?trip|by car|self ?drive|drive|driving|bike trip)\b/i.test(t)) q.modes = ["road"];
  else if (/\b(?:no flights?|without flights?|train or bus|bus or train)\b/i.test(t)) q.modes = ["road", "train"];
  // "within 100 km", "under 200kms", "150 kilometres" → radius (the web form snaps it to its 50 km stops)
  const km = t.match(/\b(\d{2,4})\s*(?:km|kms|kilomet(?:er|re)s?)\b/i);
  if (km) q.maxKm = Math.min(3000, Math.max(10, Number(km[1])));
  if (/\b(?:packed|hectic|cover maximum|see everything)\b/i.test(t)) q.pace = "packed";
  else if (/\b(?:relaxed|slow|leisurely|aaram se)\b/i.test(t)) q.pace = "relaxed";

  return q;
}
