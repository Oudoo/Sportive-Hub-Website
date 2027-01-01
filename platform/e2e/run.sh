#!/usr/bin/env bash
# End-to-end suites against a production build of the platform.
#
#   npm run build && ADMIN_EMAIL=… ADMIN_PASSWORD=… bash e2e/run.sh
#
# Needs a migrated and seeded database (SEED_DEMO=1 for the demo patient), DATABASE_URL,
# AUTH_SECRET and APP_URL in the environment, python3, and playwright + axe-core installed
# (npm i --no-save playwright axe-core && npx playwright install chromium).
# Every suite gets a freshly started server: the rate limits live in process memory, and one
# suite's sign-ins must not count against the next one's.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${E2E_PORT:-3100}"
BASE="http://localhost:${PORT}"
ADMIN_EMAIL="${ADMIN_EMAIL:?set ADMIN_EMAIL}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:?set ADMIN_PASSWORD}"
DEMO_EMAIL="${E2E_DEMO_EMAIL:-mariam@example.com}"
DEMO_PASSWORD="${E2E_DEMO_PASSWORD:-Patient-Demo-2026}"
OUT="${E2E_OUT:-e2e-artifacts}"
mkdir -p "$OUT"
export WEBHOOK_ALLOW_LOCAL=1
SERVER_PID=""

start() {
  stop
  if curl -s -o /dev/null "$BASE/api/health"; then echo "port $PORT is already in use; stop that server first"; exit 1; fi
  ./node_modules/.bin/next start -p "$PORT" > "$OUT/server-$1.log" 2>&1 &
  SERVER_PID=$!
  for _ in $(seq 1 60); do
    if curl -s -o /dev/null "$BASE/api/health"; then return 0; fi
    sleep 1
  done
  echo "server did not start"; cat "$OUT/server-$1.log"; exit 1
}
stop() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
    SERVER_PID=""
    for _ in $(seq 1 20); do curl -s -o /dev/null "$BASE/api/health" || break; sleep 0.5; done
  fi
}
trap stop EXIT

failed=()
suite() {
  local name="$1"; shift
  echo; echo "=== $name"
  start "$name"
  if "$@" 2>&1 | tee "$OUT/$name.txt"; then echo "--- $name: ok"; else echo "--- $name: FAILED"; failed+=("$name"); fi
}

echo "=== phone numbers"
npx tsx e2e/phone.test.ts | tee "$OUT/phone.txt" || failed+=("phone")
echo "=== apple wallet pass"
npx tsx e2e/apple-pass.test.ts | tee "$OUT/apple-pass.txt" || failed+=("apple-pass")

echo "=== google wallet pass"
npx tsx e2e/google-pass.test.ts | tee "$OUT/google-pass.txt" || failed+=("google-pass")

suite signup python3 e2e/signup-probe.py "$BASE" "$ADMIN_EMAIL" "$ADMIN_PASSWORD"
suite privacy python3 e2e/privacy-probe.py "$BASE" "$ADMIN_EMAIL" "$ADMIN_PASSWORD"
suite loyalty python3 e2e/loyalty-test.py "$BASE" "$ADMIN_EMAIL" "$ADMIN_PASSWORD"
suite platform python3 e2e/platform-test.py "$BASE" "$ADMIN_EMAIL" "$ADMIN_PASSWORD"
suite consent python3 e2e/consent-doctor-test.py "$BASE" "$ADMIN_EMAIL" "$ADMIN_PASSWORD"
suite pages node e2e/pages-test.js "$BASE" "$ADMIN_EMAIL" "$ADMIN_PASSWORD" "$DEMO_EMAIL" "$DEMO_PASSWORD"
suite walkthrough node e2e/walkthrough.js "$BASE" "$ADMIN_EMAIL" "$ADMIN_PASSWORD" "" "$OUT/walkthrough"
suite a11y node e2e/a11y.js "$BASE" "$ADMIN_EMAIL" "$ADMIN_PASSWORD" "" "$OUT/a11y.json"

echo
if [ ${#failed[@]} -gt 0 ]; then echo "FAILED: ${failed[*]}"; exit 1; fi
echo "all end-to-end suites passed"
