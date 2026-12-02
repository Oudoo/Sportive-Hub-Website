"""Read-mostly checks against the live admin app after a deploy.
Usage: live-check.py https://admin.sportive-hub.com <admin email> <admin password>
Creates one API key to confirm the integration API end to end, then revokes it."""
import json
import sys
import urllib.error
import urllib.request

BASE = sys.argv[1].rstrip("/")
EMAIL, PASSWORD = sys.argv[2], sys.argv[3]
results = []


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


opener = urllib.request.build_opener(NoRedirect)


def call(method, path, body=None, cookie=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    # Hostinger's firewall challenges scripted clients that look like browsers; this is a plain HTTP check.
    req.add_header("User-Agent", "curl/8.5.0")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if cookie:
        req.add_header("Cookie", f"sh_session={cookie}")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with opener.open(req, timeout=60) as res:
            payload = res.read()
            try:
                return res.status, (json.loads(payload) if payload else None), res.headers
            except Exception:
                return res.status, payload.decode(errors="replace"), res.headers
    except urllib.error.HTTPError as e:
        payload = e.read()
        try:
            return e.code, json.loads(payload), e.headers
        except Exception:
            return e.code, payload.decode(errors="replace"), e.headers


def cookie_of(headers, name="sh_session"):
    for h in headers.get_all("Set-Cookie") or []:
        if h.startswith(name + "="):
            return h.split(";", 1)[0].split("=", 1)[1]
    return None


def check(name, ok, info=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name + (f"  [{str(info)[:240]}]" if info and not ok else ""))


st, health, _ = call("GET", "/api/health")
check("/api/health: app and database up", st == 200 and isinstance(health, dict) and health.get("database") == "up", f"{st} {health}")
st, page, _ = call("GET", "/privacy")
st2, page_ar, _ = call("GET", "/privacy?lang=ar")
check("/privacy notice is public, one language at a time (English and ?lang=ar)", st == 200 and "Your privacy" in str(page) and "خصوصيتك" not in str(page) and st2 == 200 and "خصوصيتك" in str(page_ar), f"{st} {st2}")
st, _, hdr = call("GET", "/checkin?branch=SHEIKH_ZAYED&room=3&via=qr")
check("/checkin forwards a room QR to the wallet check-in", st == 307 and hdr.get("Location") == "/portal/wallet?checkin=SHEIKH_ZAYED&room=3&via=qr", f"{st} {hdr.get('Location')}")
if BASE == "https://admin.sportive-hub.com":
    for short, target in [("/join?source=qr&branch=SHEIKH_ZAYED", "https://admin.sportive-hub.com/join?source=qr&branch=SHEIKH_ZAYED"),
                          ("/checkin?branch=ALMAZA_BAY&room=2&via=nfc", "https://admin.sportive-hub.com/checkin?branch=ALMAZA_BAY&room=2&via=nfc"),
                          ("/privacy", "https://admin.sportive-hub.com/privacy")]:
        req = urllib.request.Request("https://sportive-hub.com" + short, headers={"User-Agent": "curl/8.5.0"})
        try:
            with opener.open(req, timeout=60) as res:
                code, loc = res.status, res.headers.get("Location")
        except urllib.error.HTTPError as e:
            code, loc = e.code, e.headers.get("Location")
        check(f"sportive-hub.com{short.split('?')[0]} short link forwards with its query", code == 302 and loc == target, f"{code} {loc}")
st, page, hdr = call("GET", "/login")
csp = hdr.get("content-security-policy") or ""
check("/login 200 with CSP nonce, HSTS, no X-Powered-By", st == 200 and "nonce-" in csp and "upgrade-insecure-requests" in csp and hdr.get("Strict-Transport-Security") and not hdr.get("X-Powered-By"), f"{st} {csp[:60]} hsts={hdr.get('Strict-Transport-Security')}")
st, _, hdr = call("GET", "/admin")
check("signed-out /admin redirects to login", st in (302, 307) and "/login?next=%2Fadmin" in (hdr.get("Location") or ""), f"{st} {hdr.get('Location')}")
st, _, hdr = call("GET", "/portal/rewards")
check("signed-out /portal/rewards redirects to login", st in (302, 307), st)
st, docs, _ = call("GET", "/docs")
check("/docs renders", st == 200 and "Integration API" in docs, st)
st, spec, _ = call("GET", "/api/v1/openapi.json")
check("openapi.json public, servers point at this host", st == 200 and spec["servers"][0]["url"] == BASE + "/api/v1" and "/sessions" in spec["paths"], f"{st} {spec.get('servers') if st == 200 else spec}")
st, ev, _ = call("GET", "/api/v1/events")
check("events catalogue public", st == 200 and "session.completed" in ev["events"], st)
st, nokey, hdr = call("GET", "/api/v1/ping")
check("v1 without key -> 401", st == 401 and hdr.get("WWW-Authenticate"), f"{st} {nokey}")
st, _, hdr = call("GET", "/r/SPORT-NOPE99")
check("/r/unknown -> redirect to /join", st == 302 and (hdr.get("Location") or "").endswith("/join"), f"{st} {hdr.get('Location')}")
st, joinpage, _ = call("GET", "/join?source=painmap&focus=knee")
check("/join renders with the pain-map bonus", st == 200 and "Join Sportive Hub rewards" in joinpage and "Movement starter bonus" in joinpage, st)
st, verifypage, _ = call("GET", "/verify/PT-NOPE0000")
check("/verify page is public", st == 200 and "No coupon with that code" in verifypage, st)
st, _, hdr = call("GET", "/m/not-a-token")
check("a bad wallet link -> login with the expired hint", st == 302 and "link=expired" in (hdr.get("Location") or ""), f"{st} {hdr.get('Location')}")
st, rewards_page, hdr = call("GET", "/welcome?token=bad")
check("/welcome with a bad token explains it expired", st == 200 and "expired" in rewards_page, st)

st, login, hdr = call("POST", "/api/auth/login", {"email": EMAIL, "password": PASSWORD})
cookie = cookie_of(hdr)
check("admin login works (no token in body)", st == 200 and cookie and not login.get("twoFactorRequired") and "token" not in login, f"{st} {login}")
st, ov, _ = call("GET", "/api/admin/loyalty/overview", cookie=cookie)
check("loyalty overview: settings row present with defaults", st == 200 and ov["settings"]["sessionPoints"] == 10, f"{st} {ov if st != 200 else ov.get('settings')}")
check("settings row migrated with the wallet rules (stamp card 8, vouchers 30 days, churn 30)", st == 200 and ov["settings"]["stampCardSize"] == 8 and ov["settings"]["voucherValidityDays"] == 30 and ov["settings"]["churnDays"] == 30 and ov["settings"]["painMapPoints"] == 15, f"{st} {ov.get('settings') if st == 200 else ov}")
st, tpl, _ = call("GET", "/api/admin/packs/templates", cookie=cookie)
check("pack templates seeded from the price list", st == 200 and len(tpl["items"]) >= 15 and any(t["priceEgp"] == 11999 for t in tpl["items"]), f"{st} {len(tpl.get('items', [])) if st == 200 else tpl}")
st, crm, _ = call("GET", "/api/admin/crm", cookie=cookie)
check("regulars & churn view computes on the live database", st == 200 and "counts" in crm, f"{st} {crm}")
st, feed, _ = call("GET", "/api/admin/scanner/feed", cookie=cookie)
check("scanner feed works", st == 200 and "checkIns" in feed and "entries" in feed, f"{st} {feed}")
st, team, _ = call("GET", "/api/admin/team", cookie=cookie)
check("team list includes the admin with a member code", st == 200 and any(m["email"] == EMAIL and m["memberCode"].startswith("SHM-") for m in team["items"]), f"{st} {team}")
st, csv, hdr = call("GET", "/api/admin/export/patients", cookie=cookie)
check("patients CSV export", st == 200 and "memberCode" in csv, f"{st} {str(csv)[:80]}")
st, rw, _ = call("GET", "/api/admin/loyalty/rewards", cookie=cookie)
check("starter rewards catalogue seeded", st == 200 and len(rw["items"]) >= 5, f"{st} {len(rw.get('items', [])) if st == 200 else rw}")
st, act, _ = call("GET", "/api/admin/activity?action=auth.login", cookie=cookie)
check("activity log records this sign-in with an IP", st == 200 and act["items"] and act["items"][0]["action"] == "auth.login" and act["items"][0]["ip"], f"{st} {act['items'][:1] if st == 200 else act}")
st, me, _ = call("GET", "/api/me", cookie=cookie)
check("/api/me includes programme and tier", st == 200 and "programme" in me and "tier" in me, st)
st, srch, _ = call("GET", "/api/admin/patients?q=a", cookie=cookie)
check("patient text search works on the live database", st == 200 and "items" in srch, f"{st} {srch}")
st, ledg, _ = call("GET", "/api/admin/loyalty/ledger?q=a", cookie=cookie)
st2, redm, _ = call("GET", "/api/admin/loyalty/redemptions?q=free", cookie=cookie)
st3, actq, _ = call("GET", "/api/admin/activity?q=admin&action=auth.", cookie=cookie)
check("ledger, redemption and activity text searches work live", st == 200 and st2 == 200 and st3 == 200, f"{st} {st2} {st3}")
check("live programme pays referrers on the first PAID session", ov["settings"]["referralTrigger"] == "FIRST_PAYMENT", ov["settings"]["referralTrigger"])
for path, needle in [("/admin", "Security, last 24 hours"), ("/admin/scanner", "Scan the member"), ("/admin/packs", "Sell a pack"), ("/admin/crm", "Regulars"), ("/admin/partners", "Partner perks"), ("/admin/team", "Add a team member"), ("/admin/patients", "Add member"), ("/admin/loyalty", "How the programme works"), ("/admin/loyalty/rewards", "Rewards catalogue"), ("/admin/loyalty/referrals", "Leaderboard"), ("/admin/loyalty/settings", "Programme rules"), ("/admin/integrations", "Connecting ClinicMind"), ("/admin/activity", "Activity log"), ("/account", "Two-factor sign-in"), ("/portal/wallet", "Your stamp card")]:
    st, html, hdr = call("GET", path, cookie=cookie)
    check(f"{path} renders for the admin", st == 200 and needle in html and "nonce-" in (hdr.get("content-security-policy") or ""), f"{st}")

st, key, _ = call("POST", "/api/admin/integrations/keys", {"name": "Live check (auto-revoked)", "scopes": ["patients:read"], "expiresInDays": 1}, cookie=cookie)
check("API key created", st == 201 and key["key"].startswith("shk_live_"), f"{st} {key}")
if st == 201:
    st, ping, _ = call("GET", "/api/v1/ping", headers={"Authorization": "Bearer " + key["key"]})
    check("ping with key -> ok, scopes", st == 200 and ping["key"]["scopes"] == ["patients:read"], f"{st} {ping}")
    print("   client IP as seen by the app:", ping.get("clientIp") if st == 200 else "?")
    check("client IP is detected behind Hostinger's proxy (per-IP limits work)", st == 200 and ping.get("clientIp") not in (None, "", "unknown"), ping.get("clientIp") if st == 200 else ping)
    st, lst, _ = call("GET", "/api/v1/patients?perPage=1", headers={"Authorization": "Bearer " + key["key"]})
    check("v1 patients list with key, every patient has a member code", st == 200 and "items" in lst and all(p["memberCode"].startswith("SHM-") for p in lst["items"]), f"{st} {lst}")
    st, rvk, _ = call("DELETE", f"/api/admin/integrations/keys/{key['apiKey']['id']}", cookie=cookie)
    check("key revoked -> 401", st == 200 and call("GET", "/api/v1/ping", headers={"Authorization": "Bearer " + key["key"]})[0] == 401, f"{st} {rvk}")

st, _, _ = call("POST", "/api/auth/logout", cookie=cookie)
check("logout", st == 200, st)

failed = len([r for r in results if not r])
print(f"\n{len(results) - failed}/{len(results)} live checks passed")
sys.exit(1 if failed else 0)
