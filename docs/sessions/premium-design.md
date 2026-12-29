# Worker brief – PREMIUM DESIGN: make Trippick look premium and impressive

Read `docs/sessions/README.md` first (common rules, definition of done, report format).

## Goal
The app was just renamed **Trippick** (was "Kahaan Chalein?"). The owner says the current look (saffron
orange on cream, default Tailwind feel) and icon don't look good, and wants it **more premium and
impressive** – think polished travel products (Airbnb / Linear-level care), but still light, fast and
readable on a ₹10k Android phone at 360 px.

## You own
- `apps/web/src/styles/global.css` (theme tokens, base styles, reusable component classes via `@layer components`)
- `apps/web/src/layouts/Base.astro` (header, footer, `theme-color`) – keep the head/meta/hreflang logic intact
- `apps/web/src/components/ui/Chip.tsx`, `MonthStrip.astro`, `apps/web/src/components/share/card.ts` colours
- `apps/web/public/icons/*`, `apps/web/scripts/icons.mjs`, `apps/web/public/og-default.*`,
  `apps/web/public/manifest.webmanifest` (colours only), `apps/web/public/offline` page styling if any
- **Class-name / markup-only** changes in pages and islands: `apps/web/src/pages/**`,
  `apps/web/src/islands/**`, `apps/web/src/components/{vote,share,map}/**`.

A parallel LOCATIONS worker is rewriting the logic of `components/ui/CityPicker.tsx`, `islands/finder/Finder.tsx`,
`islands/results/Results.tsx`, `islands/destination/TripPlan.tsx`. **Do not edit CityPicker.tsx.** In those
other three, keep edits to class strings only and minimal – prefer restyling through theme tokens and
shared classes in `global.css` so their logic changes merge cleanly.
Do **not** change WeekendMap band colours (colour-blind-checked) or map/border logic.

## Direction (use your judgement; justify choices in the report)
- **Palette:** move away from flat orange. Suggested: a deep, rich primary (e.g. midnight teal / ink-navy)
  with one warm accent (saffron/amber/coral) used sparingly for CTAs and highlights, warm-neutral
  surfaces. Every text/background pair must pass WCAG AA (4.5:1 body, 3:1 large text/UI).
  Keep the token names (`brand`, `brand-dark`, `ink`, `muted`, `paper`, `leaf`, `sky`) working – redefine
  values and add new tokens (e.g. `accent`, `surface`) rather than renaming, so existing classes keep working.
- **Type:** one premium, free (OFL) Latin font self-hosted (e.g. via `@fontsource-variable/*` – add with
  `pnpm --filter @kc/web add`), Latin subset only, `font-display: swap`; Hindi/Tamil fall back to Noto/system.
  Keep total font payload small (≤ ~40 KB woff2). Clear type scale; tighter headings, comfortable body.
- **Surfaces & depth:** consistent radius, soft layered shadows, subtle borders, refined header (translucent,
  compact at 360 px), polished buttons/chips/inputs (states: hover, active, focus-visible, disabled).
- **Home hero:** an impressive first screen – brand wordmark, strong headline, subtle gradient or SVG
  illustration (no heavy images), finder card that feels like the hero. Popular getaways as photo cards
  with gradient overlay text.
- **Results / destination pages:** photo-forward cards, clear match badge, tidy reason/warning lists,
  premium detail page hero (photo with gradient + title), consistent section headings.
- **Icon:** the lead made a pin-with-tick icon (`public/icons/icon.svg`) in orange. Refine it or redesign
  it to fit the new palette (must read well at 48 px and as an Android maskable icon), then run
  `node apps/web/scripts/icons.mjs` to regenerate PNGs + OG image (OG should show icon + "Trippick" +
  tagline in the new style). Update `theme-color` (Base.astro) and manifest `theme_color`/`background_color`.
- **Share card** (`components/share/card.ts`): match the new palette.
- Motion: subtle (≤200 ms transitions), respect `prefers-reduced-motion`.

## Constraints
- Mobile-first 360 px, no horizontal scroll, tap targets ≥44 px, focus visible, AA contrast.
- Performance: home first-load JS unchanged (CSS/fonts only); no new JS libraries; keep CSS lean.
- Must still look right in Hindi and Tamil (longer words, different scripts).

## Check
- Before/after screenshots (Playwright with system Chrome: `chromium.launch({ channel: "chrome" })`,
  viewport 360×780 and 1280×800) of: home, results, a destination page, long weekends, vote, saved –
  in en + one hi/ta page. Save to the session scratchpad folder and list paths in your report.
- Contrast check numbers for your main pairs.
