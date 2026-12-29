#!/usr/bin/env bash
# Local smoke test for the group-vote API. LOCAL ONLY – never point this at production.
#
#   pnpm build                                   # site assets (wrangler serves apps/web/dist)
#   cd workers/api
#   pnpm db:migrate:local                        # local D1 (.wrangler/state)
#   pnpm dev                                     # wrangler dev --test-scheduled on :8787
#   pnpm smoke                                   # in a second terminal
#
# Needs curl + jq. Exits non-zero on the first failed check.
set -euo pipefail

BASE="${BASE:-http://localhost:8787}"
case "$BASE" in
  http://localhost:*|http://127.0.0.1:*) ;;
  *) echo "Refusing to run against $BASE (local only)"; exit 2 ;;
esac
cd "$(dirname "$0")/.."
export WRANGLER_HIDE_BANNER=true

# A fake client IP per run so the rate-limit check starts from zero (wrangler dev passes it through;
# in production Cloudflare overwrites CF-Connecting-IP with the real one).
IP="203.0.113.$((RANDOM % 250 + 1))-$RANDOM"
pass=0
ok() { pass=$((pass + 1)); printf '  ✓ %s\n' "$1"; }
die() { printf '  ✗ %s\n' "$1"; exit 1; }

# req METHOD PATH [JSON] [extra curl args...] → sets $STATUS and $BODY
req() {
  local method="$1" path="$2" data="${3:-}"; shift 3 || shift $#
  local out
  if [[ -n "$data" ]]; then
    out=$(curl -sS -X "$method" "$BASE$path" -H "CF-Connecting-IP: $IP" -H 'Content-Type: application/json' --data "$data" -w '\n%{http_code}' "$@")
  else
    out=$(curl -sS -X "$method" "$BASE$path" -H "CF-Connecting-IP: $IP" -w '\n%{http_code}' "$@")
  fi
  STATUS="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
}
expect() { [[ "$STATUS" == "$1" ]] || die "$2 – expected HTTP $1, got $STATUS: $BODY"; ok "$2 ($STATUS)"; }

echo "Smoke test against $BASE (client IP $IP)"

req GET /api/health
expect 200 "health"

echo "· create"
req POST /api/polls '{"title":"Jan long weekend","creatorName":"Asha","options":["coorg","ooty","wayanad"],"originId":"bengaluru","days":3,"month":1}'
expect 201 "create poll"
ID=$(jq -r .id <<<"$BODY"); TOKEN=$(jq -r .adminToken <<<"$BODY")
[[ "$ID" =~ ^[A-Za-z0-9]{10}$ ]] && ok "poll id $ID" || die "bad poll id: $ID"
[[ ${#TOKEN} -eq 32 ]] && ok "admin token (32 chars)" || die "bad admin token"

req POST /api/polls '{"title":"x","creatorName":"A","options":["coorg"]}'
expect 400 "reject 1 option"
[[ $(jq -r .error.code <<<"$BODY") == invalid ]] && ok "error shape {error:{code,message}}: $(jq -c . <<<"$BODY")" || die "bad error shape"
STATUS=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$BASE/api/polls" -H 'Content-Type: text/plain' --data 'title=x')
expect 415 "reject non-JSON body"

echo "· vote ×3 (+ one re-vote)"
req POST "/api/polls/$ID/votes" '{"voterName":"Asha","votes":{"coorg":1,"ooty":-1}}'
expect 200 "vote 1 (Asha)"
req POST "/api/polls/$ID/votes" '{"voterName":"Ravi","votes":{"ooty":1},"note":"Cold is fine"}'
expect 200 "vote 2 (Ravi)"
req POST "/api/polls/$ID/votes" '{"voterName":"Meena","votes":{"coorg":1,"wayanad":1,"ooty":-1},"note":"<b>no html</b>"}'
expect 200 "vote 3 (Meena)"
req POST "/api/polls/$ID/votes" '{"voterName":"  ravi ","votes":{"coorg":1,"ooty":-1},"note":"Changed my mind"}'
expect 200 "re-vote (ravi → upsert, same voter)"
req POST "/api/polls/$ID/votes" '{"voterName":"X","votes":{"goa":1}}'
expect 400 "reject vote for a non-option"

echo "· results"
req GET "/api/polls/$ID"
expect 200 "get poll"
echo "$BODY" | jq -c '{title: .poll.title, tallies, winner, voters: [.voters[] | {name, note}]}'
[[ $(jq '.voters | length' <<<"$BODY") == 3 ]] && ok "3 voters" || die "expected 3 voters"
[[ $(jq -c .tallies.coorg <<<"$BODY") == '{"up":3,"down":0}' ]] && ok "coorg 👍3 👎0" || die "bad coorg tally"
[[ $(jq -c .tallies.ooty <<<"$BODY") == '{"up":0,"down":3}' ]] && ok "ooty 👍0 👎3" || die "bad ooty tally"
[[ $(jq -r .winner <<<"$BODY") == coorg ]] && ok "winner coorg" || die "expected winner coorg"
[[ $(jq -r '.voters[] | select(.name=="ravi") | .note' <<<"$BODY") == "Changed my mind" ]] && ok "upsert kept latest name + note" || die "upsert failed"

echo "· CORS / errors"
hdr=$(curl -sS -o /dev/null -D - -X OPTIONS "$BASE/api/polls" -H 'Origin: http://localhost:4321' -H 'Access-Control-Request-Method: POST' | tr -d '\r')
grep -qi '^access-control-allow-origin: http://localhost:4321' <<<"$hdr" && ok "CORS preflight allows :4321" || die "CORS missing for :4321"
hdr=$(curl -sS -o /dev/null -D - -X OPTIONS "$BASE/api/polls" -H 'Origin: https://evil.example' -H 'Access-Control-Request-Method: POST' | tr -d '\r')
grep -qi '^access-control-allow-origin' <<<"$hdr" && die "CORS allowed evil origin" || ok "CORS refuses other origins"
req GET /api/nope
expect 404 "unknown API route is JSON 404"
req GET /api/polls/doesnotexist
expect 404 "unknown poll"

echo "· admin delete"
req POST /api/polls '{"title":"Delete me","creatorName":"Asha","options":["coorg","ooty"]}'
expect 201 "create poll 2"
ID2=$(jq -r .id <<<"$BODY"); TOKEN2=$(jq -r .adminToken <<<"$BODY")
req DELETE "/api/polls/$ID2" '' -H "Authorization: Bearer wrong-token"
expect 404 "delete with wrong token refused"
req DELETE "/api/polls/$ID2" '' -H "Authorization: Bearer $TOKEN2"
expect 204 "delete with admin token"
req GET "/api/polls/$ID2"
expect 404 "deleted poll is gone"

echo "· voter cap (30 per poll)"
req POST /api/polls '{"title":"Big group","creatorName":"Asha","options":["coorg","ooty"]}'
expect 201 "create poll 3"
ID3=$(jq -r .id <<<"$BODY")
for i in $(seq 1 30); do
  req POST "/api/polls/$ID3/votes" "{\"voterName\":\"Friend $i\",\"votes\":{\"coorg\":1}}"
  [[ "$STATUS" == 200 ]] || die "voter $i should be accepted, got $STATUS"
done
ok "30 voters accepted"
req POST "/api/polls/$ID3/votes" '{"voterName":"Friend 31","votes":{"coorg":1}}'
expect 409 "31st voter refused"
req POST "/api/polls/$ID3/votes" '{"voterName":"friend 7","votes":{"ooty":-1}}'
expect 200 "existing voter can still change their vote"

echo "· rate limit (10 polls/hour per IP)"
# 3 polls created above; 7 more are allowed, the 11th is refused.
for i in $(seq 4 10); do
  req POST /api/polls '{"title":"Rate","creatorName":"Bot","options":["coorg","ooty"]}'
  [[ "$STATUS" == 201 ]] || die "poll $i should be allowed, got $STATUS"
done
ok "polls 4–10 allowed"
req POST /api/polls '{"title":"Rate","creatorName":"Bot","options":["coorg","ooty"]}'
expect 429 "poll 11 rate-limited"

echo "· expiry cron"
pnpm exec wrangler d1 execute kahaan-chalein --local --command "UPDATE polls SET expires_at = 1 WHERE id = '$ID'" >/dev/null
req GET "/api/polls/$ID"
expect 404 "expired poll hidden before cleanup"
cron=$(curl -sS -o /dev/null -w '%{http_code}' "$BASE/__scheduled?cron=0+3+*+*+*")
[[ "$cron" == 200 ]] && ok "scheduled handler ran" || die "scheduled trigger failed ($cron) – run wrangler dev --test-scheduled"
sleep 1
left=$(pnpm exec wrangler d1 execute kahaan-chalein --local --json --command "SELECT (SELECT COUNT(*) FROM polls WHERE id = '$ID') + (SELECT COUNT(*) FROM votes WHERE poll_id = '$ID') AS n" | jq '.[0].results[0].n')
[[ "$left" == 0 ]] && ok "cron deleted the expired poll and its votes" || die "expired rows left: $left"

echo "All $pass checks passed."
