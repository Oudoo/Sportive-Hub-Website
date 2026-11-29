"""End-to-end checks for security, loyalty and the integration API against a running
production server. Usage: platform-test.py http://127.0.0.1:3100 <admin email> <admin password>
Needs WEBHOOK_ALLOW_LOCAL=1 on the server (webhooks target a local receiver)."""
import base64
import hashlib
import hmac
import json
import struct
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer

BASE = sys.argv[1].rstrip("/")
ADMIN_EMAIL, ADMIN_PASSWORD = sys.argv[2], sys.argv[3]
results = []


def call(method, path, body=None, cookie=None, headers=None, raw=None):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(BASE + path, data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if cookie:
        req.add_header("Cookie", f"sh_session={cookie}")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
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


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def get_no_redirect(path, headers=None):
    opener = urllib.request.build_opener(NoRedirect)
    req = urllib.request.Request(BASE + path, method="GET")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with opener.open(req, timeout=30) as res:
            return res.status, res.headers
    except urllib.error.HTTPError as e:
        return e.code, e.headers


def cookie_of(headers, name="sh_session"):
    for h in headers.get_all("Set-Cookie") or []:
        if h.startswith(name + "="):
            return h.split(";", 1)[0].split("=", 1)[1]
    return None


def check(name, condition, info=""):
    results.append((name, bool(condition)))
    print(("PASS " if condition else "FAIL ") + name + (f"  [{str(info)[:300]}]" if info and not condition else ""))


def totp(secret_b32, offset=0):
    key = base64.b32decode(secret_b32 + "=" * (-len(secret_b32) % 8))
    counter = int(time.time() // 30) + offset
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    o = digest[-1] & 0x0F
    code = (struct.unpack(">I", digest[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{code:06d}"


def login(email, password):
    st, data, hdr = call("POST", "/api/auth/login", {"email": email, "password": password})
    return st, data, cookie_of(hdr)


# --- webhook receiver -------------------------------------------------------------------
received = []
flaky_hits = {"n": 0}


class Receiver(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length)
        entry = {"path": self.path, "headers": dict(self.headers), "body": body}
        received.append(entry)
        if self.path == "/fail":
            self.send_response(500)
        elif self.path == "/flaky":
            flaky_hits["n"] += 1
            self.send_response(503 if flaky_hits["n"] == 1 else 200)
        else:
            self.send_response(200)
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *args):
        pass


server = HTTPServer(("127.0.0.1", 3199), Receiver)
threading.Thread(target=server.serve_forever, daemon=True).start()


def verify_signature(secret, entry):
    header = entry["headers"].get("X-SportiveHub-Signature") or entry["headers"].get("x-sportivehub-signature", "")
    parts = dict(p.split("=", 1) for p in header.split(","))
    expected = hmac.new(secret.encode(), f"{parts['t']}.".encode() + entry["body"], hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, parts.get("v1", ""))


def wait_for(predicate, timeout=30):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if predicate():
            return True
        time.sleep(0.5)
    return predicate()


tag = uuid.uuid4().hex[:6]
PW = "Strong-Pass-" + tag

# ============================================================================================
# 0. headers
# ============================================================================================
st, hdr = get_no_redirect("/login")
check("page: CSP with nonce + strict-dynamic", "nonce-" in (hdr.get("content-security-policy") or "") and "strict-dynamic" in hdr.get("content-security-policy", ""), hdr.get("content-security-policy"))
check("page: HSTS, X-Frame-Options DENY, no X-Powered-By", hdr.get("Strict-Transport-Security", "").startswith("max-age=") and hdr.get("X-Frame-Options") == "DENY" and hdr.get("X-Powered-By") is None)
st, _, hdr = call("GET", "/api/updates")
check("api: Cache-Control no-store", st == 200 and "no-store" in (hdr.get("Cache-Control") or ""), hdr.get("Cache-Control"))

# ============================================================================================
# 1. registration + referral (trigger = FIRST_SESSION by default)
# ============================================================================================
a_email, b_email = f"a-{tag}@example.com", f"b-{tag}@example.com"
st, a, hdr = call("POST", "/api/auth/register", {"fullName": "Alpha Tester", "email": a_email, "password": PW, "phone": "+201000000010"})
a_cookie = cookie_of(hdr)
check("register A -> 201, SPORT- code, cookie, 0 points", st == 201 and a["user"]["referralCode"].startswith("SPORT-") and a_cookie and a["user"]["loyaltyPoints"] == 0 and "passwordHash" not in a["user"] and "totpSecret" not in a["user"], f"{st} {a}")
a_id, a_code = a["user"]["id"], a["user"]["referralCode"]
check("register: referral link is the /r/ short link", a["referralLink"].endswith("/r/" + a_code), a["referralLink"])

st, v, _ = call("POST", "/api/auth/register", {"fullName": "Weak", "email": f"w-{tag}@example.com", "password": "short123"})
check("register: password under 10 chars -> 422 on password", st == 422 and any(d["path"] == "password" for d in v["details"]), f"{st} {v}")

st, b, hdr = call("POST", "/api/auth/register", {"fullName": "Beta Tester", "email": b_email, "password": PW, "referralCode": a_code[6:].lower()})
b_cookie = cookie_of(hdr)
check("register B with A's code -> welcome bonus 25, linked", st == 201 and b["user"]["loyaltyPoints"] == 25 and b["user"]["referredById"] == a_id and b["user"]["referralQualifiedAt"] is None, f"{st} {b}")
b_id = b["user"]["id"]
st, me, _ = call("GET", "/api/me", cookie=a_cookie)
check("A not paid yet (referrer paid after friend's first PAID session)", st == 200 and me["user"]["loyaltyPoints"] == 0 and me["programme"]["referralTrigger"] == "FIRST_PAYMENT", f"{st} {me.get('user') if st == 200 else me}")

st, bad, _ = call("POST", "/api/auth/register", {"fullName": "Bad Code", "email": f"bad-{tag}@example.com", "password": PW, "referralCode": "SPORT-ZZZZZZ"})
check("invalid referral code -> 422 and no account", st == 422 and login(f"bad-{tag}@example.com", PW)[0] == 401, f"{st} {bad}")
st, dup, _ = call("POST", "/api/auth/register", {"fullName": "Dup", "email": a_email.upper(), "password": PW})
check("duplicate email -> 409", st == 409, f"{st} {dup}")

# referral short link
st, hdr = get_no_redirect("/r/" + a_code.lower())
loc = hdr.get("Location") or ""
check("/r/CODE -> 302 to /join?ref=CODE with sh_ref cookie", st == 302 and loc.endswith("/join?ref=" + a_code) and cookie_of(hdr, "sh_ref") == a_code, f"{st} {loc} {hdr.get_all('Set-Cookie')}")
st, hdr = get_no_redirect("/r/SPORT-NOPE99")
check("/r/unknown -> 302 to /join without ref", st == 302 and (hdr.get("Location") or "").endswith("/join") and cookie_of(hdr, "sh_ref") is None, hdr.get("Location"))

# ============================================================================================
# 2. admin sign-in, sessions, points with tiers/promo, referral qualification
# ============================================================================================
st, adm, admin_cookie = login(ADMIN_EMAIL, ADMIN_PASSWORD)
check("admin login -> cookie, redirect /admin, no token in body", st == 200 and admin_cookie and adm["redirectTo"] == "/admin" and "token" not in adm, f"{st} {adm}")
st, adm2, _ = call("POST", "/api/auth/login", {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD, "issueToken": True})
check("login with issueToken -> token in body usable as Bearer", st == 200 and adm2.get("token") and call("GET", "/api/me", headers={"Authorization": "Bearer " + adm2["token"]})[0] == 200, f"{st}")

st, pa, _ = call("GET", f"/api/admin/patients/{a_id}", cookie=admin_cookie)
check("admin patient A: referralClicks counted once (rate-limited per IP)", st == 200 and pa["referralClicks"] == 1 and pa["tier"]["key"] == "BRONZE", f"{st} {pa.get('referralClicks') if st == 200 else pa}")

st, s1, _ = call("POST", "/api/admin/sessions", {"patientId": b_id, "type": "PHYSIOTHERAPY", "startsAt": "2026-11-10T10:00:00+02:00"}, cookie=admin_cookie)
check("admin creates session for B", st == 201 and s1["status"] == "SCHEDULED", f"{st} {s1}")
st, s1c, _ = call("PUT", f"/api/admin/sessions/{s1['id']}", {"status": "COMPLETED"}, cookie=admin_cookie)
st2, bme, _ = call("GET", "/api/me", cookie=b_cookie)
st3, ame, _ = call("GET", "/api/me", cookie=a_cookie)
check("complete B's first session -> B +10 (Bronze); A NOT paid (no payment yet), B not qualified", st == 200 and s1c["pointsAwardedAt"] and s1c["paidAt"] is None and bme["user"]["loyaltyPoints"] == 35 and ame["user"]["loyaltyPoints"] == 0 and bme["user"]["referralQualifiedAt"] is None, f"{st} B={bme['user']['loyaltyPoints']} A={ame['user']['loyaltyPoints']}")
st, unpaid, _ = call("GET", "/api/admin/sessions?unpaid=1", cookie=admin_cookie)
check("'to be paid' filter lists B's session", st == 200 and any(x["id"] == s1["id"] for x in unpaid["items"]), f"{st}")
st, s1p, _ = call("PUT", f"/api/admin/sessions/{s1['id']}", {"paid": True, "amountPaid": 800, "paymentMethod": "INSTAPAY"}, cookie=admin_cookie)
st2, bme, _ = call("GET", "/api/me", cookie=b_cookie)
st3, ame, _ = call("GET", "/api/me", cookie=a_cookie)
check("mark B's session paid -> A +50 referral bonus, B qualified, payment recorded", st == 200 and s1p["paidAt"] and s1p["amountPaid"] == 800 and s1p["paymentMethod"] == "INSTAPAY" and ame["user"]["loyaltyPoints"] == 50 and bme["user"]["referralQualifiedAt"] and bme["user"]["loyaltyPoints"] == 35, f"{st} {s1p.get('paidAt') if st == 200 else s1p} A={ame['user']['loyaltyPoints']} B={bme['user']['loyaltyPoints']}")
st, unpaid, _ = call("GET", "/api/admin/sessions?unpaid=1", cookie=admin_cookie)
check("paid session leaves the 'to be paid' filter", st == 200 and not any(x["id"] == s1["id"] for x in unpaid["items"]), f"{st}")
st, _, _ = call("PUT", f"/api/admin/sessions/{s1['id']}", {"status": "COMPLETED", "paid": True}, cookie=admin_cookie)
st2, bme, _ = call("GET", "/api/me", cookie=b_cookie)
st3, ame, _ = call("GET", "/api/me", cookie=a_cookie)
check("completing/paying again awards nothing twice", bme["user"]["loyaltyPoints"] == 35 and ame["user"]["loyaltyPoints"] == 50, f"B={bme['user']['loyaltyPoints']} A={ame['user']['loyaltyPoints']}")
st, comp, _ = call("POST", "/api/admin/sessions", {"patientId": b_id, "type": "CUPPING", "startsAt": "2026-11-20T10:00:00+02:00", "isComplimentary": True, "paid": True}, cookie=admin_cookie)
check("a complimentary session cannot be marked paid -> 422", st == 422 and any(d["path"] == "paid" for d in comp["details"]), f"{st} {comp}")

# promotion x2
tomorrow = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() + 86400))
st, settings, _ = call("PUT", "/api/admin/loyalty/settings", {"promoLabel": "Double points test", "promoMultiplierPercent": 200, "promoEndsAt": tomorrow}, cookie=admin_cookie)
check("admin sets a x2 promotion", st == 200 and settings["promoMultiplierPercent"] == 200, f"{st} {settings}")
time.sleep(10.5)  # settings cache
st, s2, _ = call("POST", "/api/admin/sessions", {"patientId": a_id, "type": "EMS", "startsAt": "2026-11-10T11:00:00+02:00", "status": "COMPLETED"}, cookie=admin_cookie)
st3, ame, _ = call("GET", "/api/me", cookie=a_cookie)
check("session created as COMPLETED during promo -> A +20", st == 201 and ame["user"]["loyaltyPoints"] == 70 and any(t["points"] == 20 and "Double points" in (t["note"] or "") for t in ame["recentTransactions"]), f"{st} {ame['user']['loyaltyPoints']} {[t['note'] for t in ame['recentTransactions']]}")
st, _, _ = call("PUT", "/api/admin/loyalty/settings", {"promoMultiplierPercent": 100, "promoEndsAt": "", "promoLabel": ""}, cookie=admin_cookie)
time.sleep(10.5)

# tier bonus: push B to Silver (300 lifetime) then complete a session -> 10 * 1.25 = 12.5 -> 13
st, adj, _ = call("POST", f"/api/admin/patients/{b_id}/points", {"points": 300, "note": "Tier test top-up"}, cookie=admin_cookie)
st, s3, _ = call("POST", "/api/admin/sessions", {"patientId": b_id, "type": "CUPPING", "startsAt": "2026-11-11T11:00:00+02:00", "status": "COMPLETED"}, cookie=admin_cookie)
st2, bme, _ = call("GET", "/api/me", cookie=b_cookie)
check("Silver member earns +25% on sessions (13 points)", adj["balance"] == 335 and bme["tier"]["key"] == "SILVER" and bme["user"]["loyaltyPoints"] == 348, f"{adj} {bme['tier']} {bme['user']['loyaltyPoints']}")

# ============================================================================================
# 3. rewards and redemptions
# ============================================================================================
st, cat, _ = call("GET", "/api/admin/loyalty/rewards", cookie=admin_cookie)
check("seeded rewards catalogue present", st == 200 and len(cat["items"]) >= 5, f"{st}")
st, rw, _ = call("POST", "/api/admin/loyalty/rewards", {"name": f"Test reward {tag}", "kind": "DISCOUNT_PERCENT", "value": 10, "cost": 30, "stock": 1}, cookie=admin_cookie)
check("admin creates a reward with stock 1", st == 201 and rw["stock"] == 1, f"{st} {rw}")
st, gold, _ = call("POST", "/api/admin/loyalty/rewards", {"name": f"Gold only {tag}", "kind": "OTHER", "cost": 10, "minTier": "GOLD"}, cookie=admin_cookie)

st, page, _ = call("GET", "/api/me/rewards", cookie=b_cookie)
mine = next(r for r in page["rewards"] if r["id"] == rw["id"])
goldrow = next(r for r in page["rewards"] if r["id"] == gold["id"])
check("patient rewards page: eligibility computed", mine["blocker"] is None and goldrow["blocker"] == "Gold members only", f"{mine['blocker']} {goldrow['blocker']}")
st, red, _ = call("POST", "/api/me/redemptions", {"rewardId": gold["id"]}, cookie=b_cookie)
check("Silver patient cannot redeem a Gold reward -> 409", st == 409, f"{st} {red}")
st, red, _ = call("POST", "/api/me/redemptions", {"rewardId": rw["id"]}, cookie=b_cookie)
check("patient redeems -> 201 pending voucher RW-, balance -30", st == 201 and red["redemption"]["code"].startswith("RW-") and red["redemption"]["status"] == "PENDING" and red["balance"] == 318, f"{st} {red}")
voucher = red["redemption"]
st, red2, _ = call("POST", "/api/me/redemptions", {"rewardId": rw["id"]}, cookie=a_cookie)
check("stock exhausted -> 409 Out of stock", st == 409 and "stock" in red2["error"].lower(), f"{st} {red2}")
st, q, _ = call("GET", f"/api/admin/loyalty/redemptions?status=PENDING&q={voucher['code']}", cookie=admin_cookie)
check("admin finds the voucher by code", st == 200 and q["total"] == 1 and q["items"][0]["id"] == voucher["id"], f"{st} {q}")
st, ful, _ = call("PATCH", f"/api/admin/loyalty/redemptions/{voucher['id']}", {"status": "FULFILLED"}, cookie=admin_cookie)
check("admin fulfils the voucher", st == 200 and ful["status"] == "FULFILLED" and ful["handledBy"], f"{st} {ful}")
st, can, _ = call("PATCH", f"/api/admin/loyalty/redemptions/{voucher['id']}", {"status": "CANCELLED", "note": "Test refund"}, cookie=admin_cookie)
st2, bme, _ = call("GET", "/api/me", cookie=b_cookie)
check("cancel refunds points and restores stock", st == 200 and can["status"] == "CANCELLED" and bme["user"]["loyaltyPoints"] == 348 and any(t["reason"] == "REDEMPTION_REFUND" for t in bme["recentTransactions"]), f"{st} {bme['user']['loyaltyPoints']}")
st, red3, _ = call("POST", "/api/me/redemptions", {"rewardId": rw["id"]}, cookie=a_cookie)
st, canc, _ = call("DELETE", f"/api/me/redemptions/{red3['redemption']['id']}", cookie=a_cookie)
st3, ame, _ = call("GET", "/api/me", cookie=a_cookie)
check("patient cancels own pending voucher -> refund", st == 200 and canc["status"] == "CANCELLED" and ame["user"]["loyaltyPoints"] == 70, f"{st} {ame['user']['loyaltyPoints']}")
st, canc2, _ = call("DELETE", f"/api/me/redemptions/{red3['redemption']['id']}", cookie=b_cookie)
check("patient cannot cancel someone else's voucher -> 404", st == 404, st)
st, desk, _ = call("POST", f"/api/admin/patients/{a_id}/redeem", {"rewardId": rw["id"]}, cookie=admin_cookie)
check("front-desk redemption is fulfilled immediately", st == 201 and desk["redemption"]["status"] == "FULFILLED" and desk["balance"] == 40, f"{st} {desk}")
st, delr, _ = call("DELETE", f"/api/admin/loyalty/rewards/{rw['id']}", cookie=admin_cookie)
check("reward with redemptions cannot be deleted -> 409", st == 409, f"{st} {delr}")
st, delg, _ = call("DELETE", f"/api/admin/loyalty/rewards/{gold['id']}", cookie=admin_cookie)
check("unused reward can be deleted", st == 200, f"{st} {delg}")

# campaign + ledger + referrals overview
st, prev, _ = call("GET", "/api/admin/loyalty/campaign?segment=ALL_ACTIVE", cookie=admin_cookie)
st2, camp, _ = call("POST", "/api/admin/loyalty/campaign", {"segment": "ALL_ACTIVE", "points": 5, "note": "Campaign test", "confirm": True}, cookie=admin_cookie)
st3, ame, _ = call("GET", "/api/me", cookie=a_cookie)
check("campaign awards points to every active patient", st == 200 and st2 == 200 and camp["patients"] == prev["patients"] and camp["patients"] >= 2 and ame["user"]["loyaltyPoints"] == 45, f"{st} {prev} {st2} {camp} {ame['user']['loyaltyPoints']}")
st, led, _ = call("GET", "/api/admin/loyalty/ledger?reason=CAMPAIGN_BONUS", cookie=admin_cookie)
check("ledger filters by reason", st == 200 and led["total"] >= 2 and all(t["reason"] == "CAMPAIGN_BONUS" for t in led["items"]), f"{st}")
st, refo, _ = call("GET", "/api/admin/loyalty/referrals", cookie=admin_cookie)
check("referrals overview: funnel and leaderboard include A", st == 200 and refo["funnel"]["signups"] >= 1 and refo["funnel"]["qualified"] >= 1 and any(r["id"] == a_id and r["qualified"] >= 1 for r in refo["leaderboard"]), f"{st} {refo.get('funnel')}")
st, lov, _ = call("GET", "/api/admin/loyalty/overview", cookie=admin_cookie)
check("loyalty overview computes tiers and liability", st == 200 and lov["tiers"]["total"] >= 2 and lov["points"]["outstanding"] >= 45, f"{st}")
st, rs, _ = call("GET", "/api/me/referrals", cookie=a_cookie)
check("patient referral summary: friend shown by first name, qualified, points earned", st == 200 and rs["signups"] == 1 and rs["qualified"] == 1 and rs["friends"][0]["firstName"] == "Beta" and rs["pointsEarned"] == 50 and "wa.me" not in rs["message"], f"{st} {rs}")

# ============================================================================================
# 4. invitations (front-desk sign-up) and session security
# ============================================================================================
c_email = f"c-{tag}@example.com"
st, inv, _ = call("POST", "/api/admin/patients", {"fullName": "Charlie Invited", "email": c_email, "phone": "+201000000030"}, cookie=admin_cookie)
check("admin creates patient -> 201 with invitation link", st == 201 and inv["created"] and "/welcome?token=" in inv["invite"]["url"], f"{st} {inv}")
c_id = inv["patient"]["id"]
inv_token = inv["invite"]["url"].split("token=", 1)[1]
st, peek, _ = call("GET", "/api/auth/invite?token=" + inv_token)
check("invite peek names the invitee", st == 200 and peek["invitee"]["email"] == c_email, f"{st} {peek}")
check("invited account cannot sign in before setting a password", login(c_email, PW)[0] == 401)
st, acc, hdr = call("POST", "/api/auth/invite", {"token": inv_token, "password": PW})
c_cookie = cookie_of(hdr)
check("accept invite -> signed in", st == 200 and c_cookie and acc["redirectTo"] == "/portal/wallet", f"{st} {acc}")
st, again, _ = call("POST", "/api/auth/invite", {"token": inv_token, "password": PW + "x"})
check("invitation link works only once -> 410", st == 410, f"{st} {again}")
check("login works with the chosen password", login(c_email, PW)[0] == 200)
st, _, _ = call("GET", "/api/me", headers={"Cookie": "sh_session=" + inv_token})
check("an invite token is not accepted as a session", st == 401, st)

# password change bumps sessionVersion
st, _, c2 = login(c_email, PW)
st, ch, hdr = call("POST", "/api/me/password", {"currentPassword": PW, "newPassword": PW + "-new"}, cookie=c_cookie)
c_fresh = cookie_of(hdr)
check("password change -> ok, fresh cookie for this device", st == 200 and c_fresh, f"{st} {ch}")
check("other device's session is now invalid", call("GET", "/api/me", cookie=c2)[0] == 401)
check("this device keeps working with the fresh cookie", call("GET", "/api/me", cookie=c_fresh)[0] == 200)
st, rv, _ = call("POST", "/api/me/sessions/revoke", cookie=c_fresh)
check("sign out everywhere -> every cookie invalid", st == 200 and call("GET", "/api/me", cookie=c_fresh)[0] == 401)

# CSRF, body size
st, csrf, _ = call("POST", "/api/me/sessions/revoke", cookie=a_cookie, headers={"Origin": "https://evil.example", "Sec-Fetch-Site": "cross-site"})
check("cross-site cookie request blocked -> 403", st == 403, f"{st} {csrf}")
big = b'{"email":"' + b"a" * (1_100_000) + b'"}'
st, huge, _ = call("POST", "/api/auth/login", raw=big)
check("oversized body -> 413", st == 413, f"{st} {str(huge)[:80]}")

# lockout
d_email = f"d-{tag}@example.com"
call("POST", "/api/auth/register", {"fullName": "Delta Lock", "email": d_email, "password": PW})
codes = [login(d_email, "wrong-password-1")[0] for _ in range(5)]
st_locked, locked, hdr = call("POST", "/api/auth/login", {"email": d_email, "password": PW})
check("5 wrong passwords lock the account: correct password -> 429 with Retry-After", codes == [401] * 5 and st_locked == 429 and hdr.get("Retry-After"), f"{codes} {st_locked} {locked}")
st, pd, _ = call("GET", "/api/admin/patients?q=" + d_email, cookie=admin_cookie)
d_id = pd["items"][0]["id"]
st, byname, _ = call("GET", "/api/admin/patients?q=delta%20lock", cookie=admin_cookie)
st2, byledger, _ = call("GET", "/api/admin/loyalty/ledger?q=beta%20tester", cookie=admin_cookie)
st3, byred, _ = call("GET", "/api/admin/loyalty/redemptions?q=test%20reward", cookie=admin_cookie)
st4, byact, _ = call("GET", "/api/admin/activity?q=beta&action=auth.", cookie=admin_cookie)
check("text searches (patients, ledger, redemptions, activity) match case-insensitively", st == 200 and byname["total"] >= 1 and any(p["id"] == d_id for p in byname["items"]) and st2 == 200 and byledger["total"] >= 3 and st3 == 200 and byred["total"] >= 1 and st4 == 200 and byact["total"] >= 1, f"{st} {byname.get('total')} {st2} {byledger.get('total')} {st3} {byred.get('total')} {st4} {byact.get('total')}")
st, unl, _ = call("POST", f"/api/admin/patients/{d_id}/security", {"action": "unlock"}, cookie=admin_cookie)
check("admin unlock -> login works again", st == 200 and login(d_email, PW)[0] == 200, f"{st} {unl}")

# ============================================================================================
# 5. two-factor sign-in (admin)
# ============================================================================================
st, setup, _ = call("POST", "/api/me/2fa/setup", cookie=admin_cookie)
check("2fa setup -> secret, otpauth URI and QR svg", st == 200 and len(setup["secret"]) == 32 and setup["otpauthUri"].startswith("otpauth://totp/") and "<svg" in setup["qrSvg"], f"{st} {str(setup)[:120]}")
st, en, _ = call("POST", "/api/me/2fa/enable", {"code": "000000"}, cookie=admin_cookie)
check("enable with wrong code -> 422", st == 422, f"{st} {en}")
st, en, _ = call("POST", "/api/me/2fa/enable", {"code": totp(setup["secret"])}, cookie=admin_cookie)
check("enable with correct code -> 8 recovery codes", st == 200 and len(en["recoveryCodes"]) == 8 and all("-" in c for c in en["recoveryCodes"]), f"{st} {en}")
recovery = en["recoveryCodes"]
st, step1, hdr = call("POST", "/api/auth/login", {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
check("login now returns a 2fa challenge and no cookie", st == 200 and step1["twoFactorRequired"] and step1["challenge"] and cookie_of(hdr) is None, f"{st} {step1}")
st, _, _ = call("GET", "/api/me", headers={"Cookie": "sh_session=" + step1["challenge"]})
check("a 2fa challenge token is not accepted as a session", st == 401, st)
st, bad2, _ = call("POST", "/api/auth/login/2fa", {"challenge": step1["challenge"], "code": "123456"})
check("wrong 2fa code -> 401", st == 401, f"{st} {bad2}")
code_now = totp(setup["secret"])
st, done2, hdr = call("POST", "/api/auth/login/2fa", {"challenge": step1["challenge"], "code": code_now})
admin_cookie2 = cookie_of(hdr)
check("correct 2fa code -> signed in", st == 200 and admin_cookie2 and done2["redirectTo"] == "/admin", f"{st} {done2}")
st, step1b, _ = call("POST", "/api/auth/login", {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
st, replay, _ = call("POST", "/api/auth/login/2fa", {"challenge": step1b["challenge"], "code": code_now})
check("the same code cannot be replayed", st == 401, f"{st} {replay}")
st, rec, hdr = call("POST", "/api/auth/login/2fa", {"challenge": step1b["challenge"], "code": recovery[0].lower()})
check("a recovery code works instead", st == 200 and cookie_of(hdr), f"{st} {rec}")
st, step1c, _ = call("POST", "/api/auth/login", {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
st, rec2, _ = call("POST", "/api/auth/login/2fa", {"challenge": step1c["challenge"], "code": recovery[0]})
check("a used recovery code is refused", st == 401, f"{st} {rec2}")
st, acct, _ = call("GET", "/api/me", cookie=admin_cookie2)
check("profile shows 2fa enabled", st == 200 and acct["user"]["totpEnabledAt"], f"{st}")
st, dis, _ = call("POST", "/api/me/2fa/disable", {"password": "nope", "code": totp(setup["secret"], 1)}, cookie=admin_cookie2)
check("disable with wrong password -> 422", st == 422, f"{st} {dis}")
st, dis, _ = call("POST", "/api/me/2fa/disable", {"password": ADMIN_PASSWORD, "code": recovery[1]}, cookie=admin_cookie2)
st2, plain, hdr = call("POST", "/api/auth/login", {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
check("disable with password + recovery code -> login is single-step again", st == 200 and st2 == 200 and cookie_of(hdr) and not plain.get("twoFactorRequired"), f"{st} {dis} {st2} {plain}")

# ============================================================================================
# 6. integration API: keys, scopes, patients, sessions, webhooks
# ============================================================================================
st, nokey, hdr = call("GET", "/api/v1/ping")
check("v1 without key -> 401 + WWW-Authenticate", st == 401 and hdr.get("WWW-Authenticate"), f"{st} {nokey}")
scopes = ["patients:read", "patients:write", "sessions:read", "sessions:write", "loyalty:read", "loyalty:write", "webhooks:manage"]
st, k, _ = call("POST", "/api/admin/integrations/keys", {"name": f"ClinicMind test {tag}", "scopes": scopes, "expiresInDays": 30}, cookie=admin_cookie)
check("admin creates an API key (shown once)", st == 201 and k["key"].startswith("shk_live_") and len(k["key"]) == 49 and k["apiKey"]["prefix"] == k["key"][:17] and "keyHash" not in k["apiKey"], f"{st} {k}")
KEY = {"Authorization": "Bearer " + k["key"]}
st, ping, _ = call("GET", "/api/v1/ping", headers=KEY)
check("ping with key -> scopes listed", st == 200 and ping["ok"] and set(ping["key"]["scopes"]) == set(scopes), f"{st} {ping}")
st, forb, _ = call("POST", "/api/v1/updates", {"title": "Nope", "body": "x"}, headers=KEY)
check("missing scope -> 403", st == 403, f"{st} {forb}")
st, _, _ = call("GET", "/api/v1/ping", headers={"Authorization": "Bearer shk_live_" + "x" * 40})
check("unknown key -> 401", st == 401)

# webhook to local receiver
st, wh, _ = call("POST", "/api/v1/webhooks", {"name": "Receiver", "url": "http://127.0.0.1:3199/hook", "events": ["webhook.test", "patient.created", "session.completed", "session.paid", "referral.qualified", "loyalty.points_changed", "redemption.created"]}, headers=KEY)
check("create webhook via API -> secret shown once", st == 201 and wh["secret"].startswith("whsec_") and "secret" not in wh["webhook"], f"{st} {wh}")
WH_SECRET, wh_id = wh["secret"], wh["webhook"]["id"]
st, bad_url, _ = call("POST", "/api/v1/webhooks", {"name": "x", "url": "ftp://example.com/x", "events": ["webhook.test"]}, headers=KEY)
check("webhook with non-http(s) url -> 422", st == 422, f"{st} {bad_url}")
st, t, _ = call("POST", f"/api/v1/webhooks/{wh_id}/test", headers=KEY)
check("test event accepted (202)", st == 202 and t["deliveryId"], f"{st} {t}")
check("receiver got webhook.test with a valid signature and headers", wait_for(lambda: any(e["path"] == "/hook" and json.loads(e["body"])["event"] == "webhook.test" for e in received)) and all(verify_signature(WH_SECRET, e) for e in received if e["path"] == "/hook") and received[0]["headers"].get("X-SportiveHub-Event") == "webhook.test", str([(e["path"], e["headers"].get("X-SportiveHub-Event")) for e in received]))
st, dl, _ = call("GET", f"/api/v1/webhooks/{wh_id}/deliveries", headers=KEY)
check("delivery log shows SUCCESS with HTTP 200", st == 200 and dl["items"][0]["status"] == "SUCCESS" and dl["items"][0]["responseStatus"] == 200 and dl["items"][0]["attempts"] == 1, f"{st} {dl}")

# patients upsert, idempotent
ext_email = f"ext-{tag}@example.com"
st, p1, _ = call("POST", "/api/v1/patients", {"email": ext_email, "fullName": "Ext Patient", "phone": "+201000000040", "externalSource": "clinicminds", "externalId": "cm_" + tag, "referralCode": a_code}, headers=KEY)
check("v1 patient upsert -> 201 created with invite + welcome bonus", st == 201 and p1["created"] and p1["invite"]["url"] and p1["patient"]["loyaltyPoints"] == 25 and p1["patient"]["tier"] == "BRONZE" and p1["patient"]["externalId"] == "cm_" + tag, f"{st} {p1}")
ext_id = p1["patient"]["id"]
st, p2, _ = call("POST", "/api/v1/patients", {"email": ext_email, "fullName": "Ext Patient Renamed", "externalSource": "clinicminds", "externalId": "cm_" + tag}, headers=KEY)
check("same external id again -> 200 updated, not duplicated", st == 200 and not p2["created"] and p2["patient"]["id"] == ext_id and p2["patient"]["fullName"] == "Ext Patient Renamed" and p2["invite"] is None, f"{st} {p2}")
st, lk, _ = call("GET", f"/api/v1/patients/lookup?externalSource=clinicminds&externalId=cm_{tag}", headers=KEY)
st2, lk2, _ = call("GET", f"/api/v1/patients/ext:clinicminds:cm_{tag}", headers=KEY)
check("lookup by external id (query and ext: path)", st == 200 and lk["patient"]["id"] == ext_id and st2 == 200 and lk2["patient"]["id"] == ext_id, f"{st} {st2}")
check("receiver got patient.created", wait_for(lambda: any(e["path"] == "/hook" and json.loads(e["body"])["event"] == "patient.created" and json.loads(e["body"])["data"]["patient"]["id"] == ext_id for e in received)))

# sessions upsert from a booking system
st, v1s, _ = call("POST", "/api/v1/sessions", {"patientExternalId": "cm_" + tag, "externalSource": "clinicminds", "externalId": "appt_" + tag, "service": "Physiotherapy session", "startsAt": "2026-11-12T10:00:00+02:00", "practitioner": "Dr. Ahmed Alaa"}, headers=KEY)
check("v1 session upsert -> 201, service mapped to PHYSIOTHERAPY", st == 201 and v1s["created"] and v1s["session"]["type"] == "PHYSIOTHERAPY" and v1s["session"]["status"] == "SCHEDULED" and v1s["session"]["patient"]["externalId"] == "cm_" + tag, f"{st} {v1s}")
st, v1s2, _ = call("POST", "/api/v1/sessions", {"patientExternalId": "cm_" + tag, "externalSource": "clinicminds", "externalId": "appt_" + tag, "service": "Physiotherapy session", "startsAt": "2026-11-12T10:00:00+02:00", "status": "COMPLETED"}, headers=KEY)
st2, loy, _ = call("GET", f"/api/v1/patients/{ext_id}/loyalty", headers=KEY)
st3, ame, _ = call("GET", "/api/me", cookie=a_cookie)
check("same appointment sent as COMPLETED -> updated (not duplicated), +10 points, referrer A NOT paid yet", st == 200 and not v1s2["created"] and v1s2["session"]["id"] == v1s["session"]["id"] and v1s2["session"]["pointsAwardedAt"] and loy["balance"] == 35 and ame["user"]["loyaltyPoints"] == 45, f"{st} {v1s2.get('created')} {loy.get('balance') if st2 == 200 else loy} A={ame['user']['loyaltyPoints']}")
check("receiver got session.completed + loyalty.points_changed, signatures valid", wait_for(lambda: any(json.loads(e["body"])["event"] == "session.completed" for e in received) and any(json.loads(e["body"])["event"] == "loyalty.points_changed" for e in received)) and all(verify_signature(WH_SECRET, e) for e in received if e["path"] == "/hook"))
st, v1paid, _ = call("PATCH", f"/api/v1/sessions/ext:clinicminds:appt_{tag}", {"paid": True, "amountPaid": 1200, "paymentMethod": "CARD"}, headers=KEY)
st3, ame, _ = call("GET", "/api/me", cookie=a_cookie)
st2, loy, _ = call("GET", f"/api/v1/patients/{ext_id}/loyalty", headers=KEY)
check("payment received via API -> referrer A paid +50, patient's own points unchanged", st == 200 and v1paid["session"]["paidAt"] and v1paid["session"]["amountPaid"] == 1200 and ame["user"]["loyaltyPoints"] == 95 and loy["balance"] == 35, f"{st} {v1paid} A={ame['user']['loyaltyPoints']}")
check("receiver got session.paid + referral.qualified (via FIRST_PAYMENT)", wait_for(lambda: any(json.loads(e["body"])["event"] == "session.paid" for e in received) and any(json.loads(e["body"])["event"] == "referral.qualified" and json.loads(e["body"])["data"].get("via") == "FIRST_PAYMENT" for e in received)), str([json.loads(e["body"])["event"] for e in received]))
st, byext, _ = call("GET", f"/api/v1/sessions/ext:clinicminds:appt_{tag}", headers=KEY)
check("session by ext: path", st == 200 and byext["session"]["id"] == v1s["session"]["id"], f"{st}")
st, adjv, _ = call("POST", f"/api/v1/patients/{ext_id}/loyalty/adjust", {"points": 5, "note": "API bonus"}, headers=KEY)
check("v1 adjust points", st == 200 and adjv["balance"] == 40, f"{st} {adjv}")
st, rws, _ = call("GET", "/api/v1/rewards", headers=KEY)
cheap = min((r for r in rws["items"] if r["minTier"] == "BRONZE" and (r["stock"] is None or r["stock"] > 0) and r["cost"] <= 40), key=lambda r: r["cost"])
st, vred, _ = call("POST", "/api/v1/redemptions", {"patientId": ext_id, "rewardId": cheap["id"]}, headers=KEY)
check("v1 redemption is fulfilled immediately", st == 201 and vred["redemption"]["status"] == "FULFILLED" and vred["redemption"]["code"].startswith("RW-"), f"{st} {vred}")
st, vlist, _ = call("GET", f"/api/v1/redemptions?patientId={ext_id}", headers=KEY)
check("v1 list redemptions", st == 200 and vlist["total"] == 1)
st, unknown, _ = call("POST", "/api/v1/sessions", {"patientEmail": f"ghost-{tag}@example.com", "type": "EMS", "startsAt": "2026-11-12T10:00:00+02:00"}, headers=KEY)
check("session for unknown patient -> 422 with hint", st == 422 and "POST /api/v1/patients" in json.dumps(unknown), f"{st} {unknown}")

# flaky endpoint: first attempt 503, retry succeeds
st, wh2, _ = call("POST", "/api/v1/webhooks", {"name": "Flaky", "url": "http://127.0.0.1:3199/flaky", "events": ["webhook.test"]}, headers=KEY)
st, _, _ = call("POST", f"/api/v1/webhooks/{wh2['webhook']['id']}/test", headers=KEY)
ok_flaky = wait_for(lambda: call("GET", f"/api/v1/webhooks/{wh2['webhook']['id']}/deliveries", headers=KEY)[1]["items"][0]["status"] == "SUCCESS", timeout=20)
st, fd, _ = call("GET", f"/api/v1/webhooks/{wh2['webhook']['id']}/deliveries", headers=KEY)
check("failed first attempt is retried and succeeds (attempts 2)", ok_flaky and fd["items"][0]["attempts"] == 2, f"{fd['items'][0] if fd.get('items') else fd}")

# openapi + docs + events
st, spec, _ = call("GET", "/api/v1/openapi.json")
check("openapi.json is public and lists the paths", st == 200 and spec["openapi"].startswith("3.1") and "/sessions" in spec["paths"] and "Patient" in spec["components"]["schemas"], f"{st}")
st, ev, _ = call("GET", "/api/v1/events")
check("events catalogue is public", st == 200 and "session.completed" in ev["events"], st)
st, docs, _ = call("GET", "/docs")
check("/docs renders", st == 200 and "Integration API" in docs, st)

# audit log
st, act, _ = call("GET", "/api/admin/activity?action=auth.", cookie=admin_cookie)
actions = {row["action"] for row in act["items"]}
check("activity log records sign-ins, lockouts and 2fa", st == 200 and {"auth.login", "auth.locked", "auth.2fa_enabled", "auth.invite_accepted"} <= actions, f"{st} {actions}")
st, act2, _ = call("GET", "/api/admin/activity?action=redemption.", cookie=admin_cookie)
check("activity log records API-key actions with the key name", st == 200 and any(row["actorType"] == "API_KEY" and row["apiKeyName"] for row in act2["items"]), f"{st} {[ (r['actorType'], r['apiKeyName']) for r in act2['items'][:5]]}")

# revoke
st, rvk, _ = call("DELETE", f"/api/admin/integrations/keys/{k['apiKey']['id']}", cookie=admin_cookie)
check("revoked key -> 401", st == 200 and rvk["revokedAt"] and call("GET", "/api/v1/ping", headers=KEY)[0] == 401, f"{st} {rvk}")

# cleanup webhooks (keep the database tidy)
for h in (wh_id, wh2["webhook"]["id"]):
    call("DELETE", f"/api/admin/integrations/webhooks/{h}", cookie=admin_cookie)

server.shutdown()
failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
if failed:
    print("FAILED:", *failed, sep="\n  - ")
    sys.exit(1)
