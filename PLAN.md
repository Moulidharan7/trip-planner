# India Trip Finder – Product & Build Plan (v3 · lean build on top of v2)

> **Name:** **Trippick** (chosen 29 Dec 2026, replaces the working name "Kahaan Chalein?"). Live at https://trippick.kc-api.workers.dev.
> **One-liner:** Tell us your city, how many days you have and who's coming –
> we'll tell you where in India to go, how to fit it in, and what to see. Free, honest, no booking push.

This v2 replaces the earlier personal-use plan. It is designed for **public use at scale on a ₹0 budget**,
using only free and open-source data and infrastructure.


> ## v3 – Lean build (29 Dec 2026) – supersedes conflicting parts of this document
>
> **Decisions:** groups Family/Friends/Couple/Solo + kids/seniors · EN + HI + TA (HI/TA = beta translation) ·
> public repo `Moulidharan7/trip-planner` · PWA first, Play Store later · free `*.pages.dev` · working name
> "Kahaan Chalein?" · build the MVP **today** with parallel workers · **no over-engineering: use realistic
> curated data now, add heavy pipelines only if users need them.**
>
> **Changes vs v2:**
> - **Data:** curated YAML only (`data/curated/`), validated by Zod (`packages/schema`). 28 hills from
>   `hills.js` + hand-drafted destinations with source links (`verified: false`). 40 origin cities.
>   2027 holidays from the DoPT list + draft state lists for the 8 launch-metro states.
> - **New fields:** intents (snow, waterfalls, pilgrimage, wildlife, heritage, adventure, beach, food, relax,
>   trekking, nightlife), landscapes + `desert` + `backwaters`, curated `best`/`peak`/`highlights`/`closures`,
>   `stayAltitudeM` (mountain-sickness warnings use sleeping altitude), kids/seniors fit, airport/railhead hubs.
> - **Travel time:** straight-line km × road factor ÷ regional speed, overnight-aware (night train/bus saves
>   daytime), labelled "approx." – no routing engine for now.
> - **Season/crowd:** curated best/peak months + long-weekend boost – no NASA POWER / pageviews for now.
> - **Depth over breadth:** curated getaways for 8 metros (Bengaluru, Chennai, Hyderabad, Mumbai, Pune,
>   Delhi NCR, Kolkata, Ahmedabad).
> - **Maps:** official India outline; OSM tile country borders hidden. Weekend Map = outline + dots by travel band.
> - **Share images:** drawn in the browser (canvas + Web Share API) – the free Worker's 10 ms CPU can't render them.
> - **Resilience:** the static site works fully without the Worker; the Worker only does group votes (D1).
> - **Toolchain:** Node 24 LTS pinned via pnpm (`useNodeVersion`), pnpm 10 via corepack, wrangler via npx.
> - **Deferred (post-launch, only if needed):** OSM spot pipeline, routing engine/isochrones, NASA climate,
>   pageviews crowd, voice search, compare, circuits, live weather, festivals, Play Store.

---

## 0. TL;DR

- **Core:** a trip-fit engine that ranks Indian destinations by *days available × travel time from your city ×
  group (family / friends / couple / solo) × landscape (hills / plains / beach / forest) × season*,
  then shows tourist spots on a map and a day-by-day plan.
- **What makes it different:** Reach Map ("everywhere you can reach in 4 h / 8 h / overnight"),
  **Group Vote via WhatsApp**, **Long-Weekend Planner**, **Crowd & Season meter**, **Hidden Gems**,
  **family-safety flags** (altitude, kids, seniors), works **offline**, **Indian languages**.
- **Architecture:** almost everything is **pre-computed weekly** by a free GitHub Actions data pipeline from
  open data (OpenStreetMap, Wikidata, Wikipedia, Wikivoyage, NASA POWER) and served as a **static site** on
  Cloudflare Pages. Only weather forecasts, alerts and group votes are live, via a free Cloudflare Worker.
- **Platform:** **mobile-first PWA** (installable from the browser, works offline) at launch;
  **Google Play Store** listing later by wrapping the same PWA (Trusted Web Activity). See §8.1.
- **Hosting:** **Cloudflare Pages + Workers + D1** (free plan), code and pipeline on **GitHub**. See §8.2.
- **Cost:** ₹0 required. Optional: custom domain ≈ ₹800–1,000/year; Play Store one-time $25 (≈ ₹2,100) later.
- **Launch target:** public MVP before the **April–May summer-holiday planning season (2027)**,
  closed beta earlier.

---

## 1. Problem & audience

**Problem:** "We have N days at year-end / a long weekend / summer holidays – where should we go?"
Today people juggle blog listicles ("25 hill stations near Bangalore"), travel-agency packages,
ChatGPT answers they can't fully trust, and endless WhatsApp group debates.

**Primary users (India):**
| Segment | What they need |
|---|---|
| Families (kids, elderly parents) | Safe, comfortable, not too much travel, good season, kid/senior-friendly |
| Friend groups | Fun, adventure, budget-friendly, *a way to agree as a group* |
| Couples | Scenic, relaxed, less crowded |
| Solo travellers | Safe, social, backpacker-friendly, public transport |
| Working professionals | Maximise long weekends with minimum leave |

---

## 2. Competitive landscape (research, Dec 2026)

No existing product does the **exact combination** (days + start city + group + landscape → ranked Indian
destinations + spots + plan). But the space is crowded:

| Competitor | Overlap | Their weakness = our opening |
|---|---|---|
| ChatGPT / Gemini / Claude, Google Maps "Ask Maps" | Free natural-language answers | Can hallucinate; no real travel-time maths; nothing to share or vote on; same answer for everyone who phrases it differently |
| MakeMyTrip holiday-idea finder | Month + budget + purpose → destination | Exists to sell packages; generic; no travel-time fit; no group features |
| Mindtrip, Layla (AI planners) | Destination discovery + itinerary | Global/US-centric; freemium; booking-driven |
| Holidify, TravelTriangle, Tripoto | Big Indian destination guides | Static listicles; package sales; not personalised |
| Wanderlog | Itinerary organiser on a map | Only after you've picked a place |

**Trend tailwinds (Google India, 2026 travel trends):** micro-trips, solo travel, experiential travel,
**"hidden gems india" searches +400%**, Coorg was India's #1 travel search (ahead of Kashmir and Goa).

**Positioning:** *"The honest, India-first trip finder for groups."*
Not a booking site, not a chatbot. Answers "where" with real maths and real data, and helps the group decide.

---

## 3. Product principles

1. **Honest over salesy** – no bookings, no hotel prices, no sponsored rankings. Every ranking is explained.
2. **Real data, no hallucinations** – every place shown exists in open data; every number has a source.
3. **India-first** – Indian cities, holidays, trains, permits, monsoon, languages.
4. **Built for groups** – sharing and deciding together is a first-class feature.
5. **Fast and light** – loads instantly on a 4G phone; works offline once saved.
6. **Private** – no login needed, no ad trackers, cookieless analytics.
7. **₹0 to run** – free tiers + pre-computation; architecture must survive going viral.

---

## 4. Features

### 4.1 MVP core (must have at launch)

| # | Feature | Details |
|---|---|---|
| C1 | **Trip-fit finder** | Inputs: start (city or GPS), days (1–15) or dates, group, landscapes, month. Optional: travel mode (own car / train-bus / flights OK), with kids / with seniors, pace (relaxed / packed). Results update instantly. |
| C2 | **Explained results** | Each card: match %, reasons ("Great for families · Pleasant in Jan · ~5 h drive"), warnings ("Passes closed in winter", "High altitude – not ideal for toddlers"). |
| C3 | **Destination page** | About, best-months strip, crowd meter, weather, how to get there from *your* city, permits/notes, **tourist spots** (photo, type, description, opening days, Directions link), **map**. |
| C4 | **Day-by-day itinerary** | Travel-aware day 1 / last day, spots grouped by proximity, ~3 per full day, respects opening days, leisure fill. Multi-stop **circuits** for long trips (e.g. Munnar → Thekkady → Alleppey). |
| C5 | **Natural-language search bar** | "5 days family hills from Chennai in Jan" → parsed into filters by rules (no AI cost). |
| C6 | **Share** | Share link (state in URL), WhatsApp button, auto-generated **trip card image** for WhatsApp status / Instagram. |
| C7 | **PWA + offline** | Installable; save a destination/itinerary for offline use (many hill/forest areas have poor network). |

### 4.2 Standout features (our differentiators)

| # | Feature | Why it stands out | Details |
|---|---|---|---|
| S1 | **Reach Map** | Visual, shareable, impossible in a chat answer | Map of all destinations coloured by travel time from you (≤4 h, ≤8 h, overnight, flight) and by landscape. Slider: "how far am I willing to travel?" |
| S2 | **Group Vote** | Solves the WhatsApp-debate problem; **built-in viral loop** (every trip exposes 5–10 new people) | Creator shortlists 2–5 destinations → link shared to WhatsApp → members vote 👍/👎, pick preferred dates, add a note; no login (name only) → live results + "winner" card. |
| S3 | **Long-Weekend Planner** | Huge recurring search demand ("long weekends 2027"); brings users back | Indian holiday calendar → upcoming long weekends + **"take 1 leave, get 4 days"** bridges → best destinations for each window from your city. Optional web-push reminder 2 weeks before. |
| S4 | **Crowd & Season meter** | "Go now / Wait / Avoid" – nobody shows this honestly | Season comfort from climate data (temperature, rain, humidity); crowd proxy from Wikipedia pageview seasonality; "Trending this week" from daily pageviews. |
| S5 | **Hidden Gems mode** | Rides the +400% "hidden gems" trend | Prefer destinations/spots with good quality signals (photos, OSM detail, Wikidata) but low popularity (pageviews, sitelinks). |
| S6 | **Family-safety flags** | Real worry for Indian families | Altitude > 2,500 m (acute mountain sickness) warnings for kids/seniors; trek-heavy spots flagged; long ghat roads (motion sickness); monsoon landslide-prone months; permit requirements (ILP, PAP, Ladakh). |
| S7 | **Indian languages** | Global apps ignore them | English + Hindi + Tamil at launch; Telugu, Malayalam, Kannada, Marathi, Bengali via community translation. |
| S8 | **Open dataset** | Developer goodwill, backlinks, contributions | Publish "Open India Destinations" dataset (ODbL / CC BY-SA) on GitHub; accept community PRs for new places and corrections. |

### 4.3 Later (post-launch)

- **Community tips & live reports** – "Road open?", "Crowded today?", "Hidden spot here" (moderated).
- **Weather & disaster alerts** – official CAP alerts (NDMA SACHET / IMD) for destinations in your plan.
- **Road-trip mode** – stops and viewpoints along the route.
- **"Surprise me"** – random good-fit destination.
- **Trip journal** – mark visited places, build a personal travel map (stays on the device).

### 4.4 Explicitly NOT doing

Hotel prices, bookings, availability, flight/train fares, paid listings, sponsored rankings, user accounts at launch,
any paid API.

---

## 5. Key screens & flows

1. **Home** – big natural-language search + quick form (start, days, group, landscape, month) +
   "Upcoming long weekends" strip + "Trending this week".
2. **Results** – list ⇄ Reach Map toggle; filters (travel mode, kids/seniors, hidden gems, pace);
   "Add to group vote" on each card.
3. **Destination page** – hero photo, fit summary for *your* inputs, weather / crowd / season,
   getting there, spots + map, itinerary tab, share / save offline / add to vote.
4. **Group Vote** – create → share to WhatsApp → vote page (mobile-first) → live results → winner card.
5. **Long Weekends** – calendar of upcoming windows (with leave bridges) → tap → results for that window.
6. **SEO landing pages** – static pages for common searches (see §12).

---

## 6. Data strategy

### 6.1 Principle: pre-compute everything that isn't truly live

Public Overpass/OSRM servers are community resources not meant for app traffic, and free tiers have limits.
So a **weekly data pipeline (GitHub Actions, free for public repos)** builds static JSON; the website just reads files.
This scales to millions of users at ₹0.

| Data | Freshness | How |
|---|---|---|
| Destinations, categories, group fit, notes | Weekly / on PR | Curated YAML + auto-derived signals |
| Tourist spots + photos + descriptions | Weekly | OSM India extract + Wikidata + Wikipedia + Wikivoyage |
| Travel times (city → destination) | Monthly | Self-run routing on OSM data |
| Season comfort (monthly climate) | Yearly | NASA POWER climatology |
| Crowd seasonality | Monthly | Wikipedia pageviews (last 3 years) |
| "Trending this week" | Daily | Wikipedia daily pageviews |
| Weather forecast | Live (cached 1–3 h) | MET Norway via Cloudflare Worker |
| Group votes | Live | Cloudflare Worker + D1 |
| Holidays / long weekends | Yearly | Curated from official government holiday lists |

### 6.2 Sources & licences (all free)

| Source | Used for | Licence / terms | Notes |
|---|---|---|---|
| **OpenStreetMap** – Geofabrik India extract (`.osm.pbf`) | Spots, categories, roads, coastlines, protected areas | ODbL | Process offline with `osmium` – **no load on public Overpass** |
| **Wikidata** (SPARQL / dumps) | IDs, coordinates, elevation, images, sitelink count (notability) | CC0 | Seeds the destination list (hill stations, beaches, national parks, heritage sites) |
| **Wikipedia REST API** | Short descriptions | CC BY-SA | Attribute + link back |
| **Wikimedia pageviews API** | Popularity, crowd seasonality, trending | CC0 data | Send an identifying User-Agent |
| **Wikimedia Commons** | Photos | Per-image (CC BY / BY-SA / PD) | Store author + licence per photo and show credit |
| **Wikivoyage** dumps | "See / Do / Get in" content, practical tips | CC BY-SA | Keep text attributed; share-alike applies to derived text |
| **NASA POWER** API | Monthly climatology: temperature, rain, humidity | Public domain | Commercial use OK |
| **MET Norway Locationforecast** | Live forecast | CC BY 4.0, commercial OK | Requires identifying User-Agent → call from Worker, cache |
| **OurAirports** | Airports for flight-mode estimates | Public domain | |
| **OSRM or Valhalla** (self-run in CI) | Road travel-time matrix | BSD / MIT | On OSM India extract |
| **OpenFreeMap** tiles + **MapLibre GL JS** | Map display | Free, no key; BSD | Fallback: self-host Protomaps PMTiles on Cloudflare R2 (free 10 GB) |
| **Government holiday lists** (DoPT central list + major state lists) | Long weekends | Public information | Curated YAML per year |
| **NDMA SACHET / IMD CAP feeds** (later) | Weather & disaster alerts | Public | Verify feed access in a spike |

> **Why not Open-Meteo now:** it's free only for non-commercial use. If the app ever carries ads or
> sponsorship that becomes a problem. NASA POWER + MET Norway avoid this.

### 6.3 Building the destination list (target: 300+ at launch)

1. **Seed** candidates from Wikidata (instances of hill station, beach, national park, wildlife sanctuary,
   UNESCO site, tourist destination in India) + Wikivoyage India destination pages.
2. **Auto-derive** for each candidate:
   - **Hills:** elevation ≥ ~900 m or within a mountain range polygon
   - **Beach:** within ~10 km of coastline with `natural=beach` nearby
   - **Forest:** inside / near a protected area (national park, tiger reserve, sanctuary)
   - **Plains:** otherwise (heritage cities, deserts, backwaters)
   - **Group-fit signals:** adventure/nightlife POIs (friends), parks/zoos/easy terrain (family),
     scenic + quiet (couple), hostels + public transport (solo)
   - **Ideal days:** from number of notable spots and spread
3. **Curate** the top ~150 by hand (review category, group fit, ideal days, notes, permits, seasonal closures).
   `data/hills.js` (28 hand-written destinations) is the first batch – convert it to YAML.
4. **Badge** each destination as `curated` or `auto` and let users flag problems.

### 6.4 Tourist spots per destination

- Extract from OSM within ~25 km (rule of thumb: radius scales with destination size):
  `tourism=attraction|viewpoint|museum|zoo|theme_park|gallery`, `natural=waterfall|peak|beach|cave_entrance`,
  `historic=fort|castle|monument|ruins|archaeological_site`, `leisure=nature_reserve|park` (with wikidata),
  `amenity=place_of_worship` (with wikidata), `water=lake` (named).
- Enrich with Wikidata (image, sitelinks), Wikipedia summary, Wikivoyage listing text.
- **Spot score** = notability (sitelinks, pageviews) + data quality (photo, description, opening hours).
- Keep top ~15 per destination; keep the `opening_hours` tag (parse with the open-source `opening_hours.js`).
- Curated spot list (like `data/hills.js`) is a fallback when OSM data is sparse.

### 6.5 Travel time

- **Origins:** ~100 Indian cities (all state capitals + metros + tier-2 cities).
- **Road:** pre-compute a drive-time matrix origins × destinations (~30k pairs) with OSRM/Valhalla in CI.
  If CI RAM isn't enough for the India graph, run it locally once a month and commit the output.
- **Train/bus:** estimate from road distance (overnight if ~300–700 km). Indian Railways has no open API;
  only estimates, clearly labelled.
- **Flight:** nearest major airports (OurAirports) → 2.5 h airport overhead + air time (distance / 700 km/h) +
  pre-computed airport → destination drive.
- **GPS users:** snap to the nearest origin city + local distance correction.
- Every travel figure is labelled "approx." with the mode used.

---

## 7. Recommendation engine

Lives in `packages/engine` – pure TypeScript, shared by the website, Worker and tests.

### 7.1 Hard filters
- Landscape matches at least one selected category (none selected = all).
- Feasible: `daysAvailable = totalDays − roundTripTravelDays ≥ minDays`.
- Travel mode respected (e.g. "own car only" → road ≤ ~10 h each way).
- Season hard-closures (e.g. Spiti roads Nov–May) → excluded or shown greyed with reason.
- Safety: with toddlers/seniors → altitude > 3,000 m excluded unless the user overrides.

### 7.2 Score (0–100, weights configurable)

> **Current values (29 Dec 2026):** see the documented knob block at the top of `packages/engine/src/rank.ts`
> (trip-length-aware comfort budget, flight/night costs spread over the trip, weights scaled by trip length).
> Targets are encoded in `packages/engine/test/targets.test.ts`. The list below is the original design.

| Factor | Weight | Signal |
|---|---|---|
| Group fit | 20 | `fit[group] / 5` (+ kids/seniors adjustments) |
| Season comfort | 20 | Monthly comfort from temperature, rain and humidity (NASA POWER), adjusted for destination type (beach wants dry; hills OK cool) |
| Travel efficiency | 15 | `1 − roundTripTravelDays / totalDays` |
| Days fit | 10 | Enough days for the ideal stay |
| Utilisation | 10 | `min(1, plannedIdealDays / daysAvailable)` – avoids a 2-day place for a 10-day trip unless a circuit fills it |
| Crowd | 10 | Lower crowd index in the travel month scores higher (weight ↑ in Hidden Gems mode) |
| Spot richness | 10 | Number/quality of spots matching the group (e.g. adventure for friends) |
| Landscape bonus | 5 | Matches more than one selected landscape |

### 7.3 Explanations
Every score produces human reasons + warnings. Ship a **"Why not X?"** lookup: search any place and see
why it ranked low ("needs 6 days, you have 3").

### 7.4 Circuits
If spare days remain, greedily add nearby destinations (≤ ~4 h apart, in season, landscape-compatible),
order them by a shortest-path heuristic and end close to the return route.

### 7.5 Itinerary
1. Build day slots: subtract outbound/return travel from day 1 / last day (half-day travel → 1 light activity).
2. Allocate days to circuit stops; transfer days lose ~half a day.
3. Cluster spots geographically (k-means or nearest-neighbour by drive distance); one cluster per day.
4. Respect `opening_hours` (e.g. a monument closed on Fridays), sunrise/sunset spots (viewpoints → early/late).
5. Pace: relaxed = 2 spots/day, packed = 4.
6. Fill leftover time with "Leisure / local market / café".

---

## 8. Architecture & tech stack

```
            ┌───────────────────────── GitHub (public repo) ─────────────────────────┐
            │  data/curated/*.yaml   pipeline/*   apps/web   workers/api   packages/   │
            └──────────────┬──────────────────────────────────────┬──────────────────┘
                           │ GitHub Actions (weekly/daily cron)   │ on push
                           ▼                                      ▼
   OSM extract, Wikidata, Wikipedia,          build static site (Astro) + generated JSON
   Wikivoyage, pageviews, NASA POWER   ──▶   ─────────────────────────────────────────▶  Cloudflare Pages (CDN)
   routing (OSRM/Valhalla)                                                               │
                                                                                         ▼
                                                    Browser / PWA  ── MapLibre + OpenFreeMap tiles
                                                         │
                                                         ▼
                                     Cloudflare Worker (free) ── D1 (votes, reports)
                                       ├─ /weather  → MET Norway (cached 1–3 h)
                                       ├─ /vote     → create / cast / results
                                       └─ /og       → share-card images
```

| Layer | Choice | Why |
|---|---|---|
| Website | **Astro** + TypeScript, **Preact** islands | Static pre-rendering for SEO (thousands of pages), tiny JS, fast on mobile |
| Styling | Tailwind CSS (or plain CSS) | Quick, consistent, mobile-first |
| Maps | **MapLibre GL JS** + **OpenFreeMap** tiles | Open source, free, no key |
| Search / ranking | Client-side engine on a compact JSON index (~300–500 KB gzipped, split by region if needed) | Instant results, no server |
| i18n | Astro i18n routing + JSON message files | `/hi/`, `/ta/` URLs indexable by Google |
| PWA | Workbox service worker | Install + offline saved trips |
| API | **Cloudflare Workers** + **D1** (SQLite) | Free tier, edge-fast, no server to manage |
| Share images | `workers-og` / Satori in the Worker; build-time OG images for static pages | WhatsApp/Instagram previews |
| Data pipeline | Node.js (TypeScript) scripts, `osmium-tool`, OSRM/Valhalla in Docker | Runs in free GitHub Actions |
| Tests | Vitest (engine, parsers), Playwright (key flows) | |
| Analytics | Cloudflare Web Analytics | Free, cookieless, privacy-friendly |
| Errors | Sentry free tier (optional) | |

---

## 8.1 Platform: mobile-first PWA, Play Store later

The app is a **mobile-first Progressive Web App (PWA)** – a website that behaves like a mobile app.

| Stage | Platform | How | Cost |
|---|---|---|---|
| **Launch** | **PWA** on Android, iPhone and desktop | Open the link → "Add to Home Screen" → app icon, full-screen, offline saved trips | ₹0 |
| **After traction** | **Google Play Store** | Wrap the same PWA as a **Trusted Web Activity** using Google's **Bubblewrap** CLI; host `/.well-known/assetlinks.json` on the site to verify ownership | One-time **$25 (≈ ₹2,100)** Play developer fee |
| **Optional, later** | Apple App Store | Needs a native shell (e.g. Capacitor) with extra native features – Apple often rejects plain web wrappers | **$99/year (≈ ₹8,500)** |
| Not planned | Fully native (Flutter / React Native) | Separate codebase – roughly double the work | – |

**Why PWA first:** one codebase for phone and desktop; Google indexes every page (SEO is the main growth
channel); instant updates without store review; shared links open directly; ₹0.

**Why Play Store second:** most Indian users are on Android and search the Play Store; a listing adds
discoverability and trust. Same code, so updates to the website update the app automatically.

**Play Store notes (verify current policy before starting):**
- New *personal* developer accounts must run a closed test with a minimum number of testers
  (around 12) for about 14 days before publishing to production. Recruit the closed-beta group early.
- Identity verification is required for the developer account.
- The PWA must pass Lighthouse PWA checks (manifest, service worker, offline page, HTTPS).

**Mobile-first requirements (apply from day one):**
- Design for a 360 px-wide Android screen first; thumb-reachable controls; large tap targets.
- Fast on mid-range Android over 4G: JS budget ≈ 150 KB gzipped on first load, lazy-load the map.
- Offline: saved destinations, itineraries and spot lists available without network.
- Share sheet (Web Share API) and WhatsApp deep links; "Add to Home Screen" prompt after a saved trip.

---

## 8.2 Hosting

**Everything runs on Cloudflare's free plan; code and data pipeline live on GitHub.**

| Part | Where | Cost |
|---|---|---|
| Website, generated data JSON, PWA assets | **Cloudflare Pages** (served from Cloudflare's edge, incl. Mumbai, Delhi, Chennai) | Free |
| Live API: weather proxy, group votes, share-card images | **Cloudflare Workers** | Free (~100k requests/day) |
| Vote / report storage | **Cloudflare D1** (SQLite) | Free |
| Bot protection on vote creation | **Cloudflare Turnstile** | Free |
| Analytics | **Cloudflare Web Analytics** | Free |
| Source code + weekly data pipeline | **GitHub** public repo + **GitHub Actions** | Free |
| Map tiles | **OpenFreeMap** (fallback: Protomaps PMTiles on Cloudflare R2) | Free |
| Address | `<app>.pages.dev` free subdomain, or a custom domain | ₹0 / ≈ ₹800–1,000 per year |

**Deploy flow:**
1. Push to `main` on GitHub → Cloudflare Pages builds the Astro site and publishes it automatically.
2. Pull requests get automatic **preview URLs** for testing.
3. Weekly (and daily for "trending") GitHub Actions run the data pipeline, commit `data/generated/`,
   which triggers a new Pages deploy.
4. The Worker deploys from `workers/api` via `wrangler deploy` in a GitHub Action.

**Why Cloudflare over the alternatives:**

| Host | Verdict |
|---|---|
| **Cloudflare Pages + Workers** | ✅ Unlimited static bandwidth on free plan, commercial use allowed, includes serverless functions + database, edge locations in India |
| GitHub Pages | ❌ Static only (no votes/weather proxy), ~100 GB/month soft bandwidth limit, not intended for commercial apps |
| Vercel (Hobby) | ❌ Free plan is non-commercial only – ads or sponsorship later would force a paid plan |
| Netlify (free) | ⚠️ Monthly bandwidth/credit cap – a viral spike could exhaust it |

**Upgrade path if it outgrows the free plan:** Cloudflare Workers Paid ≈ $5/month (≈ ₹450) raises
request and file limits substantially. Nothing else needs to change.

---

## 9. Free-tier budget (≈ ₹0)

| Service | Free allowance (verify current limits) | Our usage plan |
|---|---|---|
| Cloudflare Pages | Unlimited static requests & bandwidth; ~500 builds/month; **~20,000 files per deployment**; 25 MiB max file size | Whole site is static – **watch the file count** (see below) |
| Cloudflare Workers | ~100k requests/day | Only weather, votes, OG images; aggressive caching |
| Cloudflare D1 | ~5 GB storage, millions of reads/day, ~100k writes/day | Votes and reports only |
| GitHub Actions | Free for public repos | Weekly/daily pipeline |
| OpenFreeMap | Free, no key | Map tiles; fallback: Protomaps on R2 |
| MET Norway | Free with fair use + caching | Cache per destination per 1–3 h |
| Domain (optional) | – | ≈ ₹800–1,000/year, or use free `*.pages.dev` |

**If it goes viral:** static traffic costs nothing; Worker load is mostly cached weather.
Votes are the only write path – add per-IP rate limits and Turnstile (free CAPTCHA) on vote creation.

**Pages file-count limit (≈ 20,000 files per deployment on the free plan):**
programmatic SEO pages (destinations × origin cities × languages) can exceed it quickly
(e.g. 300 destinations × 3 languages + 100 cities × 10 filters × 3 languages ≈ 4,000+ pages, plus images and JSON).
Mitigations, in order:
1. Pre-render only high-demand combinations (top cities × top filters); keep the rest out of the build.
2. Bundle data into a few larger JSON files (e.g. one per region) instead of one file per destination.
3. Serve the long tail of SEO pages **on demand from the Worker** (server-rendered, edge-cached).
4. If still needed, move to Workers Paid (≈ $5/month) for a higher file limit.

**Only optional spends in the whole plan:** custom domain (≈ ₹800–1,000/year) and the Google Play
developer fee (one-time $25 ≈ ₹2,100) when the Play Store phase starts.

---

## 10. Repository structure

```
kahaan-chalein/
├── apps/web/                 # Astro site (pages, components, islands, i18n, PWA)
├── workers/api/              # Cloudflare Worker: weather proxy, votes, OG images
├── packages/engine/          # Ranking, travel estimate, circuits, itinerary, NL parser (pure TS)
├── pipeline/                 # Data build scripts (seed, osm-extract, enrich, routing, climate, pageviews)
├── data/
│   ├── curated/
│   │   ├── destinations/*.yaml   # hand-curated destinations (start from data/hills.js)
│   │   ├── cities.yaml           # ~100 origin cities
│   │   ├── holidays/2027.yaml    # national + major state holidays
│   │   ├── seasonal-rules.yaml   # pass closures, park closures, monsoon risk
│   │   └── overrides.yaml        # manual fixes to auto data
│   └── generated/            # pipeline output (JSON) – published as the open dataset
├── docs/                     # contributor guide, data licence notes
├── PLAN.md
└── CLAUDE.md
```

---

## 11. Data model (generated JSON, simplified)

```ts
Destination {
  id, name, state, lat, lng, elevationM,
  cat: ("hills"|"beach"|"forest"|"plains")[],
  fit: { family, friends, couple, solo },        // 0–5
  days: [min, ideal],
  comfortByMonth: number[12],                    // 0–1 from climate
  crowdByMonth: number[12],                      // 0–1 from pageviews seasonality
  closures: { months: number[], reason }[],
  permits?: string, altitudeWarning?: boolean, notes?: string,
  airport?: { code, driveHours },
  spots: Spot[],
  photo: { url, author, licence },
  source: "curated" | "auto",
  i18n: { hi?: {...}, ta?: {...} }
}
Spot { id, name, type, lat, lng, description, photo?, openingHours?, score, osmId?, wikidata? }
TravelMatrix { originId → destinationId → { roadKm, driveHours } }
Holiday { date, name, scope: "national" | stateCode }
-- D1 (live) --
polls(id, created_at, title, start_city, days, expires_at)
poll_options(poll_id, destination_id)
votes(poll_id, voter_name, destination_id, value, dates, note, created_at)
```

---

## 12. Growth & launch plan

### 12.1 Programmatic SEO (main long-term traffic source)
Static, genuinely useful pages generated from the engine:
- `/destinations/munnar` – full guide (spots, season, crowd, how to reach from top cities)
- `/from/chennai/hills` · `/from/bengaluru/weekend` · `/from/delhi/5-days-family`
- `/long-weekends-2027` and `/long-weekends-2027/from/mumbai`
- `/best-places-in/january/beach`
- Same pages in Hindi/Tamil under `/hi/`, `/ta/`
- Structured data (schema.org `TouristDestination`, `TouristAttraction`), sitemaps, fast Core Web Vitals.

### 12.2 Built-in viral loops
- **Group Vote** links in WhatsApp groups (the main one).
- **Trip card / winner card** images for WhatsApp status and Instagram stories.
- **Reach Map screenshots** ("everything 6 hours from Bengaluru") – made for reels.

### 12.3 Launch sequence
| When | Step |
|---|---|
| Build phase | Build in public on X / LinkedIn / r/developersIndia; release the open dataset early |
| Closed beta | 50–100 users from friends and family WhatsApp groups; fix data errors |
| Public launch (before summer holidays 2027) | Reddit r/IndiaTravel, r/india, r/bangalore, r/chennai etc. (value posts, not spam); Product Hunt; Show HN (open data angle) |
| Ongoing | Before every long weekend: "Where to go this long weekend from <city>" posts + reels; collaborate with travel micro-creators (free features of their content/hidden gems) |

### 12.4 Retention (trips are infrequent)
- Long-weekend web-push reminders (opt-in).
- "Your saved trips" and travel journal on the device.
- Seasonal "Trending this week" on the home page.

---

## 13. Roadmap (solo dev + Claude Code; estimates are rough)

| Phase | Scope | Exit criteria |
|---|---|---|
| **0. Spikes** (≈1 week) | Verify: OSM India extract processing in CI; routing matrix feasibility (RAM/time); NASA POWER bulk fetch; MET Norway via Worker; OpenFreeMap with MapLibre; holiday data; **Cloudflare Pages deploy + Worker + D1 hello-world**; estimate SEO page/file count vs the ~20k limit | Each spike has a working script or a documented fallback |
| **1. Data pipeline v1** (≈2 weeks) | Seed + auto-derive 300+ destinations; convert `hills.js` to YAML; curate top 100; spots; climate; pageviews; travel matrix | `data/generated/*.json` builds weekly in Actions; spot-check 30 destinations |
| **2. Engine** (≈1 week) | Filters, scoring, explanations, circuits, itinerary, NL parser + unit tests | Vitest suite green; sensible top-5 for 20 golden test queries |
| **3. Web MVP** (≈2–3 weeks) | Home, results (list + Reach Map), destination page, itinerary, share link + WhatsApp, PWA offline, weather via Worker | Lighthouse mobile ≥ 90; works on a mid-range Android on 4G |
| **4. Group Vote + Long Weekends** (≈1–2 weeks) | Worker + D1 votes, vote pages, OG share images, holiday calendar with leave bridges | A 6-person test group completes a vote from WhatsApp end to end |
| **5. SEO + i18n** (≈1–2 weeks) | Programmatic pages, sitemaps, structured data, Hindi + Tamil | Pages indexed; translations reviewed by native speakers |
| **6. Beta → Launch** (≈2 weeks) | Closed beta, data fixes, analytics, launch posts | Public launch before summer-holiday season |
| **7. Play Store** (≈3–5 days + ~14-day closed test) | Bubblewrap TWA build, `assetlinks.json`, store listing (screenshots, Hindi/Tamil descriptions), closed test with beta group → production | App live on Google Play; same code as the website |
| **8. Post-launch** | Community reports, alerts, more languages, road-trip mode | Driven by user feedback |

---

## 14. Success metrics

| Metric | Why it matters |
|---|---|
| Searches → destination opened (%) | Are results relevant? |
| Shares per 100 sessions; votes per poll; poll → new users | Viral loop strength |
| Organic search clicks/week | SEO traction |
| Return visits around long weekends | Retention |
| Data issues reported / fixed per week | Trust & quality |

---

## 15. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Wrong / stale data hurts trust | Curated top 150, `curated/auto` badges, "Report a problem" on every page, weekly refresh, golden-query tests |
| Free-tier limits if viral | Static-first, cache weather, rate-limit votes, Turnstile; R2/Protomaps fallback for tiles |
| Routing matrix too heavy for CI | Run locally monthly and commit; fall back to distance-based estimates |
| AI chatbots get better | Our edge is real travel-time maths, group voting, long weekends, maps, offline, trust – not text generation |
| Big players copy features | Move fast, open data community, India-language depth |
| Licence mistakes (ODbL / CC BY-SA) | Attribution page, per-photo credits, keep share-alike text separate, publish derived DB under ODbL |
| Trips are infrequent → low retention | Long-weekend reminders, trending, SEO capturing intent when it happens |
| Safety advice liability | Clear disclaimers; link official sources for permits/alerts; never claim a road is open |
| Cloudflare Pages ~20k file limit (SEO pages) | Pre-render only high-demand pages, bundle JSON by region, serve long-tail pages from the Worker (§9) |
| Play Store policy hurdles (closed-testing requirement, verification) | Recruit 12+ beta testers during the closed beta; keep the PWA fully functional so the store is a bonus, not a dependency |
| iPhone PWA limitations (install prompt, push support) | Clear "Add to Home Screen" guide for iOS; core features don't depend on push |

---

## 16. Legal, attribution, privacy

- Footer + `/attribution` page: © OpenStreetMap contributors (ODbL), Wikipedia/Wikivoyage (CC BY-SA),
  Wikimedia Commons per-photo credits, NASA POWER, MET Norway (CC BY 4.0), OpenFreeMap.
- Generated dataset published under ODbL (OSM-derived) with CC BY-SA text clearly separated.
- No login, no personal data stored except voter display names in polls (auto-delete polls after 60 days).
- Cookieless analytics; privacy policy page; Turnstile only on vote creation.

---

## 17. Open decisions

Recommended defaults in **bold**:

1. **Name & domain:** "Kahaan Chalein?", "ChaloKahan", "TripFit India" – check trademark and domain availability → **pick a short Hinglish name**
2. **Groups:** **Family, Friends, Couple, Solo** (+ "with kids" / "with seniors" toggles)
3. **Launch languages:** **English + Hindi + Tamil**
4. **Repo visibility:** **public** (open source + open data is part of the growth strategy and makes GitHub Actions free)
5. **Launch window:** **closed beta ~March 2027, public launch before April–May summer holidays**
6. **Platform:** **PWA at launch; Play Store (TWA, one-time $25) after traction; App Store not planned for now**
7. **Domain:** **free `*.pages.dev` for beta; buy a custom domain (≈ ₹800–1,000/year) before public launch**

---

## Appendix A – Earlier discussion summary

- **Real-time feasibility:** live data can say *what is at a place* and *current conditions*; no API says
  *which destination suits a 5-day family trip in the hills* → curated layer + open data is required.
- **Rejected:** Google Places (paid), OpenTripMap/Geoapify (need keys), hotel/booking APIs (out of scope),
  runtime LLMs (paid), Open-Meteo (non-commercial only), relying on public Overpass/OSRM at runtime (not for app traffic).
- **Original inputs from the user:** number of days; group (family / friends); landscape (hills, plains, beach,
  forest); location → suggest the place and its tourist spots.

## Appendix B – Seed destination list (first ~75, hand-curated)

**Hills (done – `data/hills.js`, 28):** Ooty & Coonoor, Kodaikanal, Munnar, Coorg, Chikmagalur, Wayanad, Yercaud,
Shimla & Kufri, Manali, Kasol & Parvati Valley, Mussoorie, Nainital, Rishikesh & Haridwar, Dharamshala &
McLeod Ganj, Leh–Ladakh, Spiti, Auli, Darjeeling, Gangtok & North Sikkim, Shillong & Cherrapunji, Tawang,
Kashmir, Mount Abu, Mahabaleshwar & Panchgani, Lonavala & Khandala, Pachmarhi, Araku Valley, Dalhousie & Khajjiar.

**Beach (~19):** North Goa, South Goa, Gokarna & Murudeshwar, Varkala, Kovalam, Pondicherry, Alleppey & Kumarakom,
Fort Kochi, Andaman, Puri & Konark, Mahabalipuram, Kanyakumari, Rameswaram, Lakshadweep, Tarkarli & Malvan,
Alibaug, Udupi & Malpe, Visakhapatnam, Diu.

**Forest (~12):** Jim Corbett, Ranthambore, Kanha, Bandhavgarh, Kaziranga, Sundarbans, Gir, Thekkady,
Kabini & Nagarhole, Dandeli, Tadoba, Athirappilly & Valparai.

**Plains / heritage (~16):** Jaipur, Udaipur, Jaisalmer, Jodhpur, Agra, Varanasi, Hampi, Mysuru, Madurai,
Amritsar, Delhi, Rann of Kutch, Hyderabad, Aurangabad (Ajanta–Ellora), Khajuraho, Kolkata.

## Appendix C – Research sources

- Google India 2026 travel trends: https://blog.google/intl/en-in/products/experiential-micro-trips-and-solo-google-trends-reveal-indias-travel-style-in-2026/
- Coorg tops 2026 searches: https://www.timeout.com/india/news/coorg-tops-indias-travel-searches-on-google-for-2026-beating-kashmir-and-goa-121026
- Hidden gems +400%: https://www.outlooktraveller.com/destinations/india/google-trends-sees-a-400-rise-in-hidden-gems-searches-7-places-to-explore
- AI planner comparisons: https://docs.stippl.io/blog/best-ai-travel-planner-2026 · https://jotform.com/ai/best-ai-trip-planner/
- MakeMyTrip trip ideas: https://www.makemytrip.com/tripideas/weekend-getaways
- Holidify packages: https://www.holidify.com/packages/holiday-packages-to-india-263.html
