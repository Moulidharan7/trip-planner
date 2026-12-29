#!/usr/bin/env bash
# Serves the production build (apps/web/dist) + /api/* exactly like production, but with a LOCAL D1:
# wipes a private state dir, applies the migrations to it and starts `wrangler dev`.
# Used by playwright.config.ts (webServer). LOCAL ONLY – never add --remote here.
set -euo pipefail

PORT="${E2E_PORT:-8791}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STATE="$ROOT/.wrangler/e2e-state" # fresh D1 every run, so per-IP rate limits never carry over

if [[ ! -f "$ROOT/apps/web/dist/index.html" ]]; then
  echo "e2e: apps/web/dist is missing – run 'pnpm build' first" >&2
  exit 1
fi

export WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true
cd "$ROOT/workers/api"
rm -rf "$STATE"
pnpm exec wrangler d1 migrations apply kahaan-chalein --local --persist-to "$STATE" >/dev/null
exec pnpm exec wrangler dev --local --persist-to "$STATE" --port "$PORT" --show-interactive-dev-session=false
