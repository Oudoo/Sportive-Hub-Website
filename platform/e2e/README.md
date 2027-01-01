# End-to-end tests

The journeys clients and the front desk depend on, tested against a real production build
and a real database. CI runs all of them on every push (`.github/workflows/ci.yml`, job
"End-to-end"); a failure blocks the merge.

| Suite | What it proves |
| --- | --- |
| `apple-pass.test.ts` | Uses throwaway certificates to verify identifiers, the chain, ZIP contents, QR, manifest and detached signature. Requires OpenSSL and unzip. |
| `google-pass.test.ts` | Uses a local fake Google API to verify signed links, simultaneous taps, reuse, balance updates, suspension, reactivation, erasure and failure handling. |
| `phone.test.ts` | Every way an Egyptian mobile is typed (010…, +20 10…, 0020…, +20 010…, Arabic-Indic digits, pasted from WhatsApp) becomes the same number; junk is rejected. |
| `signup-probe.py` | The reception QR join, phone formats, duplicates, 40 sign-ups on one clinic Wi-Fi, staff preview, Arabic copy, room check-in signed in and signed out, roles on the QR pages, branded 404. |
| `privacy-probe.py` | Do-not-message (member and desk), erase (webhook payloads withdrawn, re-import refused, deactivated members), phone validation on staff and API paths, branch and next-path checks. |
| `loyalty-test.py` | Passwordless join, wallet links, the scanner (log, undo, vouchers, coupons), course packs, stamp card, partner perks, CRM, team roles, exports. |
| `platform-test.py` | Security (headers, CSRF, lockouts, 2FA), loyalty rules, the integration API and signed webhooks. |
| `pages-test.js` | Every page renders for the admin and a member with no browser errors or CSP violations. |
| `walkthrough.js` | Visitor, member, staff and admin through every module on desktop (1440×900) and iPhone 13, through the normal UI, checking each result. |
| `a11y.js` | WCAG 2.1 AA (axe-core) on the client and front-desk screens. |

## Run them locally

```bash
cd platform
npm run build
npm i --no-save playwright axe-core && npx playwright install chromium
ADMIN_EMAIL=admin@example.test ADMIN_PASSWORD='…' bash e2e/run.sh
```

The database must be migrated and seeded with `SEED_DEMO=1` (`npx prisma migrate deploy && npx prisma db seed`);
use a throwaway database, the suites create test members. Output and screenshots go to `e2e-artifacts/`.
Each suite gets a freshly started server, because the rate limits live in process memory.

After a deploy, `python3 e2e/live-check.py https://admin.sportive-hub.com <admin email> <admin password>` is the smoke test
for production: read-mostly, it signs in and creates then revokes one API key. The other suites never touch production.
