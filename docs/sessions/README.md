# Worker hand-off – common rules (read first)

You are one of several parallel workers building **Kahaan Chalein?**, an India trip-finder PWA, today.
The lead integrates all branches. Quality and a working result matter more than extra features.

## Read before coding
1. `CLAUDE.md` and the **v3 lean-build** section at the top of `PLAN.md`.
2. Contracts – **do not change** (ask the lead in your final report if you need a change):
   - `packages/schema/src/index.ts` – data + engine types (Zod).
   - `packages/engine/src/index.ts` – engine public API signatures (only the engine worker edits its bodies).
   - Component contracts in `apps/web/src/components/{map,share,vote}/*.tsx` – keep the exported props.
3. Your brief: `docs/sessions/<your-worker>.md`.

## Setup (you are in an isolated git worktree)
```bash
pnpm install        # pnpm pins Node 24 – never use brew, docker, sudo or global installs
pnpm data           # builds data/generated/bundle.json from data/curated/**
pnpm dev            # site at http://localhost:4321 (optional)
```

## Rules
- **Edit only the paths your brief owns.** Shared files (layout, i18n index, schema, engine index) belong to
  the lead. If you need a change there, describe it in your final report.
- UI strings: `apps/web/src/i18n/locales/<lang>/<your-feature>.json` – add **en, hi and ta** for every key
  (natural, simple Hindi/Tamil; hi/ta fall back to en if missing). Use `t(lang, key, params)`.
- Mobile-first (360 px), accessible (labels, focus, contrast, 44 px tap targets), fast (islands hydrate
  `client:visible`/`client:idle`; first-load JS ≤150 KB gz on the home page).
- No secrets, no personal data, no paid APIs, no calls to public Overpass/OSRM.
- Dependencies: avoid new ones. If essential, add with `pnpm --filter <pkg> add <dep>` and say so in your report.
- Keep code simple and readable; short doc comments on exported things. No over-engineering.

## Definition of done
```bash
pnpm validate && pnpm typecheck && pnpm test && pnpm build   # all must pass
```
Then **commit on your branch** (git identity is already configured: `Moulidharan7 <moulistark2008@gmail.com>`).
Small, meaningful commits. Every commit message ends with:
```
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
**Do not push, do not merge, do not touch `main`, do not deploy, do not run remote D1 commands.**

## Final report (your last message)
- Branch name and commit hashes
- What works (with the commands you ran and their real output, trimmed)
- What is incomplete or risky
- Any change you need in lead-owned files
