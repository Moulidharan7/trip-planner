/**
 * One-time converter: data/hills.js → data/curated/destinations/<id>.yaml
 * Adds the v3 fields (interests, kids/seniors fit, peak, highlights, closures, stay altitude,
 * airport/railhead hubs, source). Values are curated approximations – verified:false.
 *   pnpm --filter @kc/schema exec tsx src/convert-hills.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { stringify } from "yaml";
import { Destination, type DestinationInput } from "./index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const ctx: { DESTINATIONS?: unknown[] } = {};
vm.runInNewContext(readFileSync(join(root, "data/hills.js"), "utf8"), { window: ctx, globalThis: ctx });
const src = ctx.DESTINATIONS as any[];

const STATE: Record<string, string> = {
  "Tamil Nadu": "TN", Kerala: "KL", Karnataka: "KA", "Himachal Pradesh": "HP", Uttarakhand: "UK",
  Ladakh: "LA", "West Bengal": "WB", Sikkim: "SK", Meghalaya: "ML", "Arunachal Pradesh": "AR",
  "Jammu & Kashmir": "JK", Rajasthan: "RJ", Maharashtra: "MH", "Madhya Pradesh": "MP", "Andhra Pradesh": "AP",
};

type H = [number[], string, string];
type Extra = {
  interests: string[];
  kids: number;
  seniors: number;
  peak: number[];
  alt: number;
  hl?: H[];
  closures?: { months: number[]; reason: string; hard?: boolean }[];
  air?: [string, string, number];
  rail?: [string, string, number];
  wiki: string;
  permits?: string;
};

const X: Record<string, Extra> = {
  ooty: { interests: ["relax", "waterfalls"], kids: 5, seniors: 4, peak: [4, 5, 6, 12], alt: 2240, hl: [[[5], "blooms", "Summer Flower Show at the Botanical Garden"]], air: ["CJB", "Coimbatore", 3.5], rail: ["MTP", "Mettupalayam", 1.5], wiki: "Ooty" },
  kodaikanal: { interests: ["relax", "trekking"], kids: 5, seniors: 4, peak: [4, 5, 6, 12], alt: 2130, air: ["IXM", "Madurai", 3.5], rail: ["KQN", "Kodai Road", 2.5], wiki: "Kodaikanal" },
  munnar: { interests: ["relax", "wildlife", "trekking"], kids: 5, seniors: 4, peak: [4, 5, 12, 1], alt: 1530, hl: [[[6, 7, 8], "monsoon", "Misty monsoon greenery and full waterfalls"]], closures: [{ months: [2, 3], reason: "Eravikulam National Park usually closed for Nilgiri tahr calving" }], air: ["COK", "Kochi", 3.5], rail: ["AWY", "Aluva", 3], wiki: "Munnar" },
  coorg: { interests: ["relax", "waterfalls", "food", "adventure"], kids: 5, seniors: 4, peak: [10, 11, 12, 1, 4, 5], alt: 1150, hl: [[[7, 8, 9], "waterfalls", "Abbey and Iruppu falls in full flow"]], air: ["CNN", "Kannur", 2.5], rail: ["MYS", "Mysuru", 3], wiki: "Kodagu_district" },
  chikmagalur: { interests: ["trekking", "waterfalls", "heritage", "relax"], kids: 4, seniors: 4, peak: [10, 11, 12, 1], alt: 1090, hl: [[[8, 9, 10], "waterfalls", "Hebbe and Jhari falls at their best after the monsoon"]], air: ["IXE", "Mangaluru", 3], rail: ["DRU", "Kadur", 1], wiki: "Chikmagalur" },
  wayanad: { interests: ["wildlife", "trekking", "waterfalls", "heritage"], kids: 5, seniors: 4, peak: [10, 11, 12, 1, 4, 5], alt: 780, air: ["CCJ", "Kozhikode", 2.5], rail: ["CLT", "Kozhikode", 2.5], wiki: "Wayanad_district" },
  yercaud: { interests: ["relax"], kids: 5, seniors: 5, peak: [4, 5], alt: 1500, hl: [[[5], "festival", "Summer Festival and Flower Show"]], air: ["TRZ", "Tiruchirappalli", 3.5], rail: ["SA", "Salem", 1], wiki: "Yercaud" },
  shimla: { interests: ["snow", "heritage", "relax"], kids: 5, seniors: 4, peak: [5, 6, 12, 1], alt: 2200, hl: [[[12, 1, 2], "snow", "Snowfall likely in Shimla and Kufri"]], air: ["IXC", "Chandigarh", 3.5], rail: ["KLK", "Kalka", 3], wiki: "Shimla" },
  manali: { interests: ["snow", "adventure", "trekking"], kids: 4, seniors: 3, peak: [5, 6, 12, 1], alt: 2050, hl: [[[12, 1, 2], "snow", "Snow at Solang and Sissu"], [[5, 6], "clear-views", "Rohtang Pass open with snowfields"]], air: ["KUU", "Bhuntar (Kullu)", 1.5], rail: ["CDG", "Chandigarh", 8], wiki: "Manali,_Himachal_Pradesh", permits: "Rohtang Pass needs an online permit (seasonal, roughly May–Oct)." },
  kasol: { interests: ["trekking", "relax", "nightlife"], kids: 2, seniors: 1, peak: [5, 6, 10], alt: 1580, air: ["KUU", "Bhuntar (Kullu)", 1], rail: ["CDG", "Chandigarh", 7], wiki: "Kasol" },
  mussoorie: { interests: ["relax", "heritage"], kids: 5, seniors: 4, peak: [5, 6, 12], alt: 2000, hl: [[[1], "snow", "Occasional snowfall in Landour"]], air: ["DED", "Dehradun", 2], rail: ["DDN", "Dehradun", 1.5], wiki: "Mussoorie" },
  nainital: { interests: ["relax"], kids: 5, seniors: 4, peak: [5, 6, 10, 12], alt: 2080, air: ["PGH", "Pantnagar", 2], rail: ["KGM", "Kathgodam", 1.25], wiki: "Nainital" },
  rishikesh: { interests: ["adventure", "pilgrimage", "relax"], kids: 4, seniors: 4, peak: [3, 4, 5, 10, 11], alt: 370, hl: [[[10, 11, 3, 4, 5], "rafting", "White-water rafting season on the Ganga"]], closures: [{ months: [7, 8], reason: "Rafting suspended during the monsoon" }], air: ["DED", "Dehradun (Jolly Grant)", 0.75], rail: ["HW", "Haridwar", 0.75], wiki: "Rishikesh" },
  dharamshala: { interests: ["trekking", "heritage", "relax"], kids: 4, seniors: 3, peak: [5, 6, 10], alt: 2080, air: ["DHM", "Gaggal (Kangra)", 0.5], rail: ["PTK", "Pathankot", 3], wiki: "McLeod_Ganj" },
  ladakh: { interests: ["adventure", "heritage"], kids: 1, seniors: 1, peak: [6, 7, 8], alt: 3500, hl: [[[6, 7], "festival", "Hemis Festival at Hemis Monastery"]], closures: [{ months: [11, 12, 1, 2, 3, 4], reason: "Road passes closed; extreme cold", hard: true }], air: ["IXL", "Leh", 0.2], wiki: "Leh", permits: "Inner Line Permit needed for Nubra, Pangong and Tso Moriri (online)." },
  spiti: { interests: ["adventure", "heritage"], kids: 1, seniors: 1, peak: [7, 8], alt: 3800, closures: [{ months: [11, 12, 1, 2, 3, 4, 5], reason: "Kunzum Pass road closed", hard: true }], air: ["KUU", "Bhuntar (Kullu)", 8], wiki: "Spiti_Valley" },
  auli: { interests: ["snow", "adventure", "trekking"], kids: 3, seniors: 2, peak: [1, 2, 5, 6], alt: 2800, hl: [[[1, 2, 3], "skiing", "Ski season on the Auli slopes"]], air: ["DED", "Dehradun", 8], rail: ["RKSH", "Rishikesh", 9], wiki: "Auli,_India" },
  darjeeling: { interests: ["relax", "heritage", "food"], kids: 5, seniors: 4, peak: [4, 5, 10, 11], alt: 2040, hl: [[[10, 11], "clear-views", "Clearest Kanchenjunga views from Tiger Hill"]], air: ["IXB", "Bagdogra", 3], rail: ["NJP", "New Jalpaiguri", 3], wiki: "Darjeeling" },
  gangtok: { interests: ["snow", "relax", "heritage"], kids: 4, seniors: 3, peak: [4, 5, 10, 11], alt: 1650, hl: [[[1, 2, 3], "snow", "Snow at Tsomgo Lake and Nathu La"], [[4, 5], "blooms", "Rhododendrons in Yumthang Valley"]], air: ["IXB", "Bagdogra", 4], rail: ["NJP", "New Jalpaiguri", 4], wiki: "Gangtok", permits: "Tsomgo, Nathu La and North Sikkim need permits via a registered agent." },
  shillong: { interests: ["waterfalls", "adventure", "relax"], kids: 4, seniors: 3, peak: [10, 11, 12, 4, 5], alt: 1500, hl: [[[6, 7, 8, 9], "waterfalls", "Cherrapunji falls at full power in the monsoon"], [[11], "blooms", "Cherry blossoms in Shillong"]], air: ["GAU", "Guwahati", 3], rail: ["GHY", "Guwahati", 3], wiki: "Shillong" },
  tawang: { interests: ["snow", "heritage", "adventure"], kids: 2, seniors: 2, peak: [4, 5, 10], alt: 3050, hl: [[[12, 1, 2], "snow", "Snow at Sela Pass"]], air: ["TEZ", "Tezpur", 9], wiki: "Tawang", permits: "Inner Line Permit required for Indian nationals (online)." },
  kashmir: { interests: ["snow", "relax", "adventure"], kids: 5, seniors: 4, peak: [4, 5, 6, 12, 1], alt: 1585, hl: [[[12, 1, 2], "snow", "Snow and skiing in Gulmarg"], [[4], "blooms", "Tulip Garden in bloom"]], air: ["SXR", "Srinagar", 0.5], rail: ["SINA", "Srinagar", 0.5], wiki: "Srinagar" },
  mountabu: { interests: ["pilgrimage", "relax", "heritage"], kids: 5, seniors: 5, peak: [5, 6, 10, 11, 12], alt: 1220, air: ["UDR", "Udaipur", 3.5], rail: ["ABR", "Abu Road", 0.75], wiki: "Mount_Abu" },
  mahabaleshwar: { interests: ["relax", "food", "heritage"], kids: 5, seniors: 4, peak: [4, 5, 10, 11, 12], alt: 1350, hl: [[[12, 1, 2, 3], "festival", "Strawberry season"]], closures: [{ months: [7, 8], reason: "Very heavy monsoon rain; many viewpoints shut" }], air: ["PNQ", "Pune", 3], rail: ["PUNE", "Pune", 3], wiki: "Mahabaleshwar" },
  lonavala: { interests: ["waterfalls", "trekking", "heritage"], kids: 5, seniors: 4, peak: [7, 8, 9], alt: 620, hl: [[[6, 7, 8, 9], "monsoon", "Monsoon waterfalls and green Sahyadris"], [[5, 6], "fireflies", "Fireflies near Rajmachi"]], air: ["PNQ", "Pune", 1.5], rail: ["LNL", "Lonavala", 0], wiki: "Lonavala" },
  pachmarhi: { interests: ["waterfalls", "wildlife", "trekking"], kids: 5, seniors: 4, peak: [5, 6, 12], alt: 1070, closures: [{ months: [7, 8, 9], reason: "Satpura safari zones closed in the monsoon" }], air: ["BHO", "Bhopal", 5], rail: ["PPI", "Pipariya", 1.5], wiki: "Pachmarhi" },
  araku: { interests: ["relax", "waterfalls"], kids: 5, seniors: 4, peak: [12, 1], alt: 910, air: ["VTZ", "Visakhapatnam", 3], rail: ["ARK", "Araku", 0], wiki: "Araku_Valley" },
  dalhousie: { interests: ["relax", "snow"], kids: 5, seniors: 4, peak: [5, 6], alt: 1970, hl: [[[1, 2], "snow", "Snow at Khajjiar and Dainkund"]], air: ["DHM", "Gaggal (Kangra)", 3.5], rail: ["PTK", "Pathankot", 2.5], wiki: "Dalhousie,_India" },
};

let n = 0;
for (const d of src) {
  const x = X[d.id];
  if (!x) throw new Error(`no enrichment for ${d.id}`);
  const input: DestinationInput = {
    id: d.id,
    name: d.name,
    state: STATE[d.state] as any,
    lat: d.lat,
    lng: d.lng,
    cat: d.cat,
    interests: x.interests as any,
    fit: { ...d.fit, kids: x.kids, seniors: x.seniors },
    best: d.best,
    peak: x.peak,
    highlights: (x.hl ?? []).map(([months, tag, text]) => ({ months, tag: tag as any, text })),
    closures: (x.closures ?? []).map((c) => ({ hard: false, ...c })),
    days: d.days,
    budget: d.budget,
    stayAltitudeM: x.alt,
    remote: d.remote,
    airport: x.air && { code: x.air[0], name: x.air[1], driveHours: x.air[2] },
    railhead: x.rail && { code: x.rail[0], name: x.rail[1], driveHours: x.rail[2] },
    about: d.about,
    note: d.note,
    permits: x.permits,
    places: d.places.map(([name, type, desc]: string[]) => ({ name, type, desc })),
    source: `https://en.wikipedia.org/wiki/${x.wiki}`,
    verified: false,
  };
  const parsed = Destination.parse(input); // throws on schema errors
  const clean = JSON.parse(JSON.stringify(parsed)); // drop undefined
  writeFileSync(join(root, "data/curated/destinations", `${d.id}.yaml`), stringify(clean, { lineWidth: 0 }));
  n++;
}
console.log(`converted ${n} destinations`);
