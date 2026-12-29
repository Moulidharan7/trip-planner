# Worker: LONG WEEKENDS + SHARE

**Owns:** `packages/engine/src/longweekends.ts`, `packages/engine/test/longweekends.test.ts`,
`apps/web/src/pages/[...lang]/long-weekends.astro` (+ sub-pages if needed), `apps/web/src/islands/longweekends/**`,
`apps/web/src/components/share/**`, locales `longweekends.json`, `share.json`.

## 1. `findLongWeekends` (engine, pure) – keep the signature in `longweekends.ts`
Days off = weekly offs (`sat-sun`; `sun`; `2nd-4th-sat` = Sundays + 2nd & 4th Saturdays of the month) +
holidays with `scope "IN"` and kind gazetted, + `kind "state"` for `opts.state`, + restricted if
`includeRestricted`. Windows: every maximal run of off-days with length ≥ `minDays` (default 3), plus
**bridges**: join off-runs separated by ≤ `maxLeaves` working days when the total is ≥ 4 days
(`leavesNeeded`, `leaveDates`). Dedupe, sort by start date, keep the best (fewest leaves per extra day)
when windows overlap heavily. Tests with `data/curated/holidays/2027.yaml` (load the bundle):
Republic Day Tue 26 Jan → 1 leave (Mon 25) → Sat 23–Tue 26 (4 days);
Good Friday Fri 26 Mar → Fri 26–Sun 28 natural; Holi Tue 23 + Good Friday Fri 26 → 3 leaves → Sat 20–Sun 28
(9 days); Diwali Fri 29 Oct → 3 days natural; `2nd-4th-sat` and `sun` patterns change results.

## 2. Long Weekends page (EN/HI/TA) – the growth wedge, SEO title "Long weekends 2027 in India + leave hacks"
Static content computed at build time (central holidays, Sat+Sun off, 0 and up to 2 leaves) so Google sees
it, plus an island: state (Central only + the 8 metro states: KA, TN, TG, MH, DL, WB, GJ), weekly off
(Sat+Sun / Sunday only / 2nd & 4th Saturday), max leaves 0–3, include optional (restricted) holidays.
Window cards: dates + weekday, "Take 2 leaves → get 5 days off", holidays involved, "Find trips for these
dates" → `/results?c=<kc.city>&d=<days>&m=<month>&lw=1` (city from localStorage `kc.city`, else ask).
Upcoming windows first. Share "My 2027 leave plan" via ShareBar.

## 3. `ShareBar` (implement the contract in `components/share/ShareBar.tsx`)
WhatsApp deep link (`https://wa.me/?text=`), native Web Share (`navigator.share`; when
`navigator.canShare({files})` → attach a generated PNG card), copy link, copy text, graceful fallbacks.
`components/share/card.ts`: draw a 1080×1350 card on canvas – brand colours (`#e8590c`, `#fffbf5`),
title, subtitle, badge, optional photo (`crossOrigin="anonymous"`; if the canvas gets tainted, redraw without
photo), footer with the site URL. `components/share/format.ts`: small helpers for WhatsApp text
(`*bold*`, bullets, emojis). Card generation must not block the UI and must work offline (no photo).
