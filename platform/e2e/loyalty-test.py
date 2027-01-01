"""End-to-end checks for the loyalty upgrade: passwordless join, wallet links, the scanner
(log, undo, vouchers, coupons), course packs, stamp card, partner perks, CRM, team roles,
exports and the v1 packs endpoint. Usage: loyalty-test.py http://127.0.0.1:3100 <admin email> <admin password>"""
import json
import sys
import time
import urllib.error
import urllib.request
import uuid

BASE = sys.argv[1].rstrip("/")
ADMIN_EMAIL, ADMIN_PASSWORD = sys.argv[2], sys.argv[3]
results = []


def call(method, path, body=None, cookie=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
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


def get_no_redirect(path, cookie=None):
    opener = urllib.request.build_opener(NoRedirect)
    req = urllib.request.Request(BASE + path, method="GET")
    if cookie:
        req.add_header("Cookie", f"sh_session={cookie}")
    try:
        with opener.open(req, timeout=30) as res:
            return res.status, res.headers
    except urllib.error.HTTPError as e:
        return e.code, e.headers


def cookie_attr(headers, name="sh_session"):
    for h in headers.get_all("Set-Cookie") or []:
        if h.startswith(name + "="):
            return h
    return None


def cookie_of(headers, name="sh_session"):
    h = cookie_attr(headers, name)
    return h.split(";", 1)[0].split("=", 1)[1] if h else None


def check(name, condition, info=""):
    results.append((name, bool(condition)))
    print(("PASS " if condition else "FAIL ") + name + (f"  [{str(info)[:300]}]" if info and not condition else ""))


def login(email, password):
    st, body, hdr = call("POST", "/api/auth/login", {"email": email, "password": password})
    return st, cookie_of(hdr), body


tag = uuid.uuid4().hex[:6]
PW = "Strong-Pass-" + tag
phone_digits = str(int(time.time()))[-8:]
PHONE = "010" + phone_digits  # a fresh Egyptian mobile each run

st, admin_cookie, adm = login(ADMIN_EMAIL, ADMIN_PASSWORD)
check("admin signs in", st == 200 and admin_cookie, f"{st} {adm}")
st, settings, _ = call("GET", "/api/admin/loyalty/settings", cookie=admin_cookie)
check("settings carry the new rules", st == 200 and settings["stampCardSize"] >= 2 and settings["voucherValidityDays"] >= 1 and settings["painMapPoints"] >= 0 and settings["churnDays"] > settings["atRiskDays"], f"{st} {settings}")
# A known baseline for the run: 2 stamps per card, pain-map bonus 15, referral paid on first payment.
st, settings, _ = call("PUT", "/api/admin/loyalty/settings", {"stampCardSize": 2, "painMapPoints": 15, "sessionPoints": 10, "referralTrigger": "FIRST_PAYMENT", "promoEndsAt": "", "promoMultiplierPercent": 100}, cookie=admin_cookie)
check("admin sets a 2-stamp card for the test", st == 200 and settings["stampCardSize"] == 2, f"{st} {settings}")
st, bad, _ = call("PUT", "/api/admin/loyalty/settings", {"atRiskDays": 30, "churnDays": 20}, cookie=admin_cookie)
check("churn days must exceed at-risk days -> 422", st == 422 and any(d["path"] == "churnDays" for d in bad["details"]), f"{st} {bad}")

# ============================================================================================
# 1. passwordless join from the pain map
# ============================================================================================
st, joined, hdr = call("POST", "/api/loyalty/join", {"fullName": "Mona Member", "phone": PHONE, "source": "painmap", "focusArea": "knee", "preferredBranch": "SHEIKH_ZAYED"})
m_cookie = cookie_of(hdr)
cookie_line = cookie_attr(hdr) or ""
check("join -> 201, SHM- member code, +15 pain-map points, wallet link, long cookie", st == 201 and joined["user"]["memberCode"].startswith("SHM-") and joined["user"]["loyaltyPoints"] == 15 and joined["user"]["email"] is None and "/m/" in joined["link"] and m_cookie and "Max-Age=15552000" in cookie_line and joined["redirectTo"] == "/portal/wallet", f"{st} {joined} {cookie_line}")
m_id, m_code, m_link = joined["user"]["id"], joined["user"]["memberCode"], joined["link"]
st, dup, _ = call("POST", "/api/loyalty/join", {"fullName": "Mona Again", "phone": "+20" + PHONE[1:]})
check("same number joining again -> 409 (never reuses the account)", st == 409 and any(d["path"] == "phone" for d in dup["details"]), f"{st} {dup}")
st, badphone, _ = call("POST", "/api/loyalty/join", {"fullName": "No Phone", "phone": "1234"})
check("an impossible mobile number -> 422 on phone", st == 422 and any(d["path"] == "phone" for d in badphone["details"]), f"{st} {badphone}")

token = m_link.rsplit("/m/", 1)[1]
st, hdr = get_no_redirect("/m/" + token)
link_cookie = cookie_of(hdr)
check("wallet link -> 302 to /portal/wallet with a session cookie", st == 302 and (hdr.get("Location") or "").endswith("/portal/wallet") and link_cookie, f"{st} {hdr.get('Location')}")
st, hdr = get_no_redirect("/m/" + token + "x")
check("a tampered wallet link -> /login?link=expired", st == 302 and "link=expired" in (hdr.get("Location") or ""), f"{st} {hdr.get('Location')}")
st, hdr = get_no_redirect("/m/" + token + "?checkin=SHEIKH_ZAYED&room=3&via=nfc")
check("a wallet link with a room keeps the check-in parameters", st == 302 and "checkin=SHEIKH_ZAYED" in (hdr.get("Location") or "") and "room=3" in (hdr.get("Location") or ""), f"{st} {hdr.get('Location')}")

st, w, _ = call("GET", "/api/me/wallet", cookie=link_cookie)
check("wallet: QR svg, scanner link in the QR, points, 2-stamp card, no password yet", st == 200 and "<svg" in w["qrSvg"] and "/admin/scanner?code=" + m_code in w["qrText"] and w["points"]["balance"] == 15 and w["stamps"]["size"] == 2 and w["stamps"]["count"] == 0 and w["member"]["hasPassword"] is False and w["packs"] == [] and w["vouchers"] == [], f"{st} {str(w)[:300]}")
st, hdr = get_no_redirect("/portal/wallet?checkin=SHEIKH_ZAYED&room=3", cookie=link_cookie)
check("wallet page renders for the member", st == 200, st)
st, hdr = get_no_redirect("/portal/wallet?checkin=ALMAZA_BAY&room=2&via=qr")
check("signed-out wallet link -> login keeps the full path", st in (302, 307) and "next=%2Fportal%2Fwallet%3Fcheckin%3DALMAZA_BAY" in (hdr.get("Location") or ""), f"{st} {hdr.get('Location')}")

st, _, _ = call("POST", "/api/me/wallet/google")
check("Google Wallet requires sign-in", st == 401)
st, _, _ = call("GET", "/api/me/wallet/apple")
check("Apple Wallet requires sign-in", st == 401)
st, aw, _ = call("GET", "/api/me/wallet/apple", cookie=link_cookie)
check("Apple Wallet not configured -> 404 with a clear message", st == 404 and "Apple Wallet" in aw["error"], st)
st, gw, _ = call("POST", "/api/me/wallet/google", cookie=link_cookie)
check("Google Wallet not configured -> 404 with a clear message", st == 404 and "Google Wallet" in gw["error"], f"{st} {gw}")
st, push, _ = call("GET", "/api/me/push", cookie=link_cookie)
check("push endpoint says whether it is configured", st == 200 and "configured" in push, f"{st} {push}")

# ============================================================================================
# 2. check-in from a room tag, then the scanner turns it into a session
# ============================================================================================
st, ci, _ = call("POST", "/api/me/checkin", {"branch": "SHEIKH_ZAYED", "roomNumber": 3, "method": "NFC_TAG"}, cookie=link_cookie)
check("member checks in -> 201 PENDING room 3", st == 201 and ci["created"] and ci["checkIn"]["status"] == "PENDING" and ci["checkIn"]["roomNumber"] == 3, f"{st} {ci}")
st, ci2, _ = call("POST", "/api/me/checkin", {"branch": "SHEIKH_ZAYED", "roomNumber": 4, "method": "QR_SELF"}, cookie=link_cookie)
check("checking in twice reuses the pending one", st == 200 and ci2["created"] is False and ci2["checkIn"]["id"] == ci["checkIn"]["id"], f"{st} {ci2}")
st, feed, _ = call("GET", "/api/admin/scanner/feed", cookie=admin_cookie)
check("scanner feed lists the waiting member with the room", st == 200 and any(c["id"] == ci["checkIn"]["id"] and c["user"]["memberCode"] == m_code and c["roomNumber"] == 3 for c in feed["checkIns"]), f"{st} {feed['checkIns'][:2] if st == 200 else feed}")

st, t1, _ = call("POST", "/api/admin/scanner/inspect", {"code": w["qrText"]}, cookie=admin_cookie)
check("inspect the QR link -> member with pending check-in and suggested service", st == 200 and t1["kind"] == "member" and t1["member"]["id"] == m_id and t1["member"]["pendingCheckIn"]["roomNumber"] == 3 and t1["member"]["suggestedType"] == "PHYSIOTHERAPY" and t1["member"]["pointsPerSession"] == 10, f"{st} {str(t1)[:300]}")
st, t2, _ = call("POST", "/api/admin/scanner/inspect", {"code": "010 " + phone_digits[:4] + " " + phone_digits[4:]}, cookie=admin_cookie)
check("inspect a typed phone number -> the same member", st == 200 and t2["kind"] == "member" and t2["member"]["id"] == m_id, f"{st} {str(t2)[:200]}")
st, t3, _ = call("POST", "/api/admin/scanner/inspect", {"code": "SHM-NOPE0000"}, cookie=admin_cookie)
check("inspect an unknown code -> kind none with a reason", st == 200 and t3["kind"] == "none" and t3["reason"], f"{st} {t3}")
st, srch, _ = call("GET", "/api/admin/scanner/search?q=Mona%20Mem", cookie=admin_cookie)
check("name search finds the member", st == 200 and any(h["id"] == m_id for h in srch["items"]), f"{st} {srch}")

st, r1, _ = call("POST", "/api/admin/scanner/action", {"action": "LOG_SESSION", "memberId": m_id, "type": "PHYSIOTHERAPY", "branch": "SHEIKH_ZAYED", "paid": True, "amountPaid": 999, "paymentMethod": "CASH", "checkInId": ci["checkIn"]["id"]}, cookie=admin_cookie)
check("log session from the scanner -> +10 points, stamp 1/2, undo handle", st == 201 and r1["auditId"] and "+10 points" in r1["message"] and r1["member"]["loyaltyPoints"] == 25 and r1["member"]["stamps"]["count"] == 1 and r1["member"]["pendingCheckIn"] is None and r1["details"]["paid"] is True, f"{st} {r1}")
st, feed, _ = call("GET", "/api/admin/scanner/feed", cookie=admin_cookie)
entry = next((e for e in feed["entries"] if e["id"] == r1["auditId"]), None) if st == 200 else None
check("feed: check-in resolved, the action is listed with undo", st == 200 and not any(c["id"] == ci["checkIn"]["id"] for c in feed["checkIns"]) and entry and entry["canUndo"] and entry["patient"] == "Mona Member", f"{st} {entry}")
st, sess, _ = call("GET", f"/api/admin/sessions?patientId={m_id}", cookie=admin_cookie)
check("the session exists as COMPLETED, paid, tagged with the room tag method", st == 200 and sess["total"] == 1 and sess["items"][0]["status"] == "COMPLETED" and sess["items"][0]["paidAt"] and sess["items"][0]["checkInMethod"] == "NFC_TAG" and sess["items"][0]["roomNumber"] == 3, f"{st} {sess['items'][:1] if st == 200 else sess}")

st, u1, _ = call("POST", f"/api/admin/scanner/undo/{r1['auditId']}", cookie=admin_cookie)
st2, w2, _ = call("GET", "/api/me/wallet", cookie=link_cookie)
st3, sess2, _ = call("GET", f"/api/admin/sessions?patientId={m_id}", cookie=admin_cookie)
check("undo -> session removed, points and stamp back, check-in pending again", st == 200 and st2 == 200 and w2["points"]["balance"] == 15 and w2["stamps"]["count"] == 0 and st3 == 200 and sess2["total"] == 0 and w2["pendingCheckIn"] and w2["pendingCheckIn"]["id"] == ci["checkIn"]["id"], f"{st} {u1} balance={w2.get('points')} stamps={w2.get('stamps')} sessions={sess2.get('total')}")
st, u2, _ = call("POST", f"/api/admin/scanner/undo/{r1['auditId']}", cookie=admin_cookie)
check("undoing twice -> 409", st == 409, f"{st} {u2}")
st, hist, _ = call("GET", f"/api/admin/patients/{m_id}", cookie=admin_cookie)
check("the ledger shows the reversal, lifetime points reduced too", st == 200 and any(t["reason"] == "REVERSAL" and t["points"] == -10 for t in hist["loyaltyTransactions"]) and hist["lifetimePoints"] == 15, f"{st} {[(t['reason'], t['points']) for t in hist.get('loyaltyTransactions', [])][:5]} lifetime={hist.get('lifetimePoints')}")
st, dis, _ = call("POST", f"/api/admin/scanner/checkins/{ci['checkIn']['id']}/dismiss", cookie=admin_cookie)
check("dismiss the pending check-in", st == 200 and call("GET", "/api/me/wallet", cookie=link_cookie)[1]["pendingCheckIn"] is None, f"{st} {dis}")

# ============================================================================================
# 3. course packs: sell, use from the scanner, finish; stamp card completes into a gift
# ============================================================================================
st, tpl, _ = call("GET", "/api/admin/packs/templates", cookie=admin_cookie)
ems4 = next((t for t in tpl["items"] if t["type"] == "EMS" and t["sessions"] == 4), None) if st == 200 else None
check("seeded pack templates from the price list (EMS 4 sessions at 2,599)", st == 200 and ems4 and ems4["priceEgp"] == 2599 and any(t["type"] == "PHYSIOTHERAPY" and t["sessions"] == 12 and t["priceEgp"] == 8999 for t in tpl["items"]), f"{st} {[(t['name'], t['priceEgp']) for t in tpl.get('items', [])][:6]}")
st, pack, _ = call("POST", "/api/admin/packs", {"patientId": m_id, "templateId": ems4["id"], "paid": True, "paymentMethod": "CARD", "expiresInDays": 180}, cookie=admin_cookie)
check("sell the EMS 4-pack -> 201, snapshot of name/price, paid", st == 201 and pack["totalSessions"] == 4 and pack["priceEgp"] == 2599 and pack["paidAt"] and pack["status"] == "ACTIVE" and pack["user"]["id"] == m_id, f"{st} {pack}")
st, w3, _ = call("GET", "/api/me/wallet", cookie=link_cookie)
check("wallet shows the pack with 4 left", st == 200 and len(w3["packs"]) == 1 and w3["packs"][0]["remaining"] == 4 and w3["packs"][0]["expiresAt"], f"{st} {w3.get('packs')}")
st, t4, _ = call("POST", "/api/admin/scanner/inspect", {"code": m_code}, cookie=admin_cookie)
check("scanner suggests the pack's service and lists the pack", st == 200 and t4["member"]["suggestedType"] == "EMS" and t4["member"]["activePacks"][0]["remaining"] == 4, f"{st} {t4['member']['activePacks'] if st == 200 else t4}")

st, r2, _ = call("POST", "/api/admin/scanner/action", {"action": "LOG_SESSION", "memberId": m_id, "type": "EMS", "branch": "SHEIKH_ZAYED", "coursePackId": pack["id"], "practitioner": "Coach Sara"}, cookie=admin_cookie)
check("log an EMS session from the pack -> 3 left, +10 points, stamp 1/2", st == 201 and "3 left in pack" in r2["message"] and r2["member"]["activePacks"][0]["remaining"] == 3 and r2["member"]["loyaltyPoints"] == 25 and r2["member"]["stamps"]["count"] == 1, f"{st} {r2}")
st, unpaid, _ = call("GET", "/api/admin/sessions?unpaid=1", cookie=admin_cookie)
check("a pack session never shows as unpaid", st == 200 and not any(x["id"] == r2["details"]["sessionId"] for x in unpaid["items"]), f"{st}")
st, notpack, _ = call("POST", "/api/admin/scanner/action", {"action": "LOG_SESSION", "memberId": m_id, "type": "EMS", "coursePackId": "nope"}, cookie=admin_cookie)
check("a pack that is not the member's -> 422", st == 422, f"{st} {notpack}")

# the stamp card completes on the second session: make the full-card gift a reward
st, cat, _ = call("GET", "/api/admin/loyalty/rewards?all=1", cookie=admin_cookie)
gift = cat["items"][0] if st == 200 and cat["items"] else None
if not gift:
    st, gift, _ = call("POST", "/api/admin/loyalty/rewards", {"name": "Free cupping add-on", "kind": "OTHER", "cost": 40, "minTier": "BRONZE"}, cookie=admin_cookie)
st, settings, _ = call("PUT", "/api/admin/loyalty/settings", {"stampRewardId": gift["id"]}, cookie=admin_cookie)
check("admin picks the full-card gift", st == 200 and settings["stampRewardId"] == gift["id"], f"{st} {settings}")
st, r3, _ = call("POST", "/api/admin/scanner/action", {"action": "LOG_SESSION", "memberId": m_id, "type": "EMS", "branch": "SHEIKH_ZAYED", "coursePackId": pack["id"]}, cookie=admin_cookie)
check("second session completes the stamp card -> gift voucher issued, card resets, 2 left in pack", st == 201 and "stamp card complete" in r3["message"] and r3["details"]["stampCompleted"] and r3["details"]["stampVoucherId"] and r3["member"]["stamps"]["count"] == 0 and r3["member"]["activePacks"][0]["remaining"] == 2 and len(r3["member"]["pendingVouchers"]) == 1 and r3["member"]["pendingVouchers"][0]["source"] == "STAMP_CARD", f"{st} {r3}")
st, w4, _ = call("GET", "/api/me/wallet", cookie=link_cookie)
gift_voucher = w4["vouchers"][0] if st == 200 and w4["vouchers"] else None
check("wallet: the gift voucher is a ticket with a QR, expiry and zero points spent; stamps completed = 1", st == 200 and gift_voucher and gift_voucher["pointsSpent"] == 0 and gift_voucher["source"] == "STAMP_CARD" and "<svg" in gift_voucher["qrSvg"] and gift_voucher["expiresAt"] and w4["stamps"]["cardsCompleted"] == 1 and w4["points"]["balance"] == 35, f"{st} {gift_voucher} {w4.get('stamps')} {w4.get('points')}")

st, t5, _ = call("POST", "/api/admin/scanner/inspect", {"code": gift_voucher["code"].lower()}, cookie=admin_cookie)
check("inspect the voucher code -> kind voucher with the member", st == 200 and t5["kind"] == "voucher" and t5["voucher"]["status"] == "PENDING" and t5["member"]["id"] == m_id, f"{st} {str(t5)[:200]}")
st, r4, _ = call("POST", "/api/admin/scanner/action", {"action": "REDEEM_VOUCHER", "code": gift_voucher["code"]}, cookie=admin_cookie)
check("redeem the voucher from the scanner -> fulfilled", st == 201 and r4["auditId"] and "Redeemed" in r4["message"] and r4["member"]["pendingVouchers"] == [], f"{st} {r4}")
st, u3, _ = call("POST", f"/api/admin/scanner/undo/{r4['auditId']}", cookie=admin_cookie)
st2, t6, _ = call("POST", "/api/admin/scanner/inspect", {"code": gift_voucher["code"]}, cookie=admin_cookie)
check("undo the redemption -> voucher pending again", st == 200 and st2 == 200 and t6["voucher"]["status"] == "PENDING", f"{st} {u3} {t6.get('voucher') if st2 == 200 else t6}")
st, r5, _ = call("POST", "/api/admin/scanner/action", {"action": "REDEEM_VOUCHER", "code": gift_voucher["code"]}, cookie=admin_cookie)
st, r6, _ = call("POST", "/api/admin/scanner/action", {"action": "REDEEM_VOUCHER", "code": gift_voucher["code"]}, cookie=admin_cookie)
check("a voucher cannot be redeemed twice -> 409", st == 409, f"{st} {r6}")

# finish the pack
for _ in range(2):
    st, rr, _ = call("POST", "/api/admin/scanner/action", {"action": "LOG_SESSION", "memberId": m_id, "type": "EMS", "coursePackId": pack["id"]}, cookie=admin_cookie)
check("the last pack session finishes the pack", st == 201 and "pack finished" in rr["message"] and rr["member"]["activePacks"] == [], f"{st} {rr}")
st, packs, _ = call("GET", f"/api/admin/packs?userId={m_id}&status=COMPLETED", cookie=admin_cookie)
check("admin pack list shows it COMPLETED 4/4", st == 200 and packs["total"] == 1 and packs["items"][0]["usedSessions"] == 4 and packs["items"][0]["status"] == "COMPLETED", f"{st} {packs}")
st, w5, _ = call("GET", "/api/me/wallet", cookie=link_cookie)
check("wallet moves the pack to history", st == 200 and w5["packs"] == [] and any(p["id"] == pack["id"] and p["status"] == "COMPLETED" for p in w5["recentPacks"]), f"{st} {w5.get('recentPacks')}")
st, fix, _ = call("PATCH", f"/api/admin/packs/{pack['id']}", {"usedSessions": 3}, cookie=admin_cookie)
check("admin correction: 3 used reopens the pack", st == 200 and fix["status"] == "ACTIVE" and fix["usedSessions"] == 3, f"{st} {fix}")
st, over, _ = call("PATCH", f"/api/admin/packs/{pack['id']}", {"usedSessions": 9}, cookie=admin_cookie)
check("used sessions above the size -> 422", st == 422, f"{st} {over}")

# ============================================================================================
# 4. partner perks: claim, verify, use
# ============================================================================================
st, offer, _ = call("POST", "/api/admin/partners", {"partnerName": f"Test Café {tag}", "title": "15% off any drink", "badge": "-15%", "emoji": "☕", "kind": "DISCOUNT", "zone": "SHEIKH_ZAYED", "terms": "One per visit."}, cookie=admin_cookie)
check("admin creates a partner offer", st == 201 and offer["id"] and offer["isActive"], f"{st} {offer}")
st, gold, _ = call("POST", "/api/admin/partners", {"partnerName": f"Gold Spa {tag}", "title": "Free sauna", "kind": "GIFT", "minTier": "GOLD"}, cookie=admin_cookie)
st, w6, _ = call("GET", "/api/me/wallet", cookie=link_cookie)
mine = next((o for o in w6["offers"] if o["id"] == offer["id"]), None) if st == 200 else None
goldo = next((o for o in w6["offers"] if o["id"] == gold["id"]), None) if st == 200 else None
check("wallet lists the offers with eligibility (Bronze cannot take the Gold one)", mine and mine["blocker"] is None and mine["claim"] is None and goldo and goldo["blocker"] == "Gold members only", f"{mine} {goldo}")
st, claim, _ = call("POST", f"/api/me/partners/{offer['id']}/claim", cookie=link_cookie)
check("claim -> 201 PT- coupon with expiry", st == 201 and claim["claim"]["code"].startswith("PT-") and claim["claim"]["status"] == "ACTIVE" and claim["claim"]["expiresAt"], f"{st} {claim}")
code = claim["claim"]["code"]
st, again, _ = call("POST", f"/api/me/partners/{offer['id']}/claim", cookie=link_cookie)
check("claiming again returns the same coupon", st == 201 and again["claim"]["code"] == code, f"{st} {again}")
st, nogold, _ = call("POST", f"/api/me/partners/{gold['id']}/claim", cookie=link_cookie)
check("a Gold-only offer -> 409 for a Bronze member", st == 409, f"{st} {nogold}")
st, w7, _ = call("GET", "/api/me/wallet", cookie=link_cookie)
mine = next((o for o in w7["offers"] if o["id"] == offer["id"]), None)
check("wallet shows the coupon as a ticket with a QR", mine and mine["claim"]["code"] == code and "<svg" in mine["claim"]["qrSvg"], f"{mine}")
st, v, _ = call("GET", f"/api/verify/{code.lower()}")
check("public verify -> partner sees first name only, valid", st == 200 and v["coupon"]["status"] == "ACTIVE" and v["coupon"]["memberFirstName"] == "Mona" and "fullName" not in json.dumps(v) and v["coupon"]["partnerName"] == offer["partnerName"], f"{st} {v}")
st, page = get_no_redirect(f"/verify/{code}")
check("the /verify page renders without sign-in", st == 200, st)
st, used, _ = call("POST", f"/api/verify/{code}")
check("partner marks the coupon used", st == 200 and used["coupon"]["status"] == "USED" and used["coupon"]["usedAt"], f"{st} {used}")
st, used2, _ = call("POST", f"/api/verify/{code}")
check("using it twice -> 409", st == 409, f"{st} {used2}")
st, t7, _ = call("POST", "/api/admin/scanner/inspect", {"code": code}, cookie=admin_cookie)
check("scanner inspects the coupon: USED, member attached", st == 200 and t7["kind"] == "partner" and t7["coupon"]["status"] == "USED" and t7["member"]["id"] == m_id, f"{st} {str(t7)[:200]}")
st, nope, _ = call("GET", "/api/verify/PT-NOPE0000")
check("unknown coupon -> 404", st == 404, st)

# ============================================================================================
# 5. CRM, member links, front-desk members
# ============================================================================================
st, crm, _ = call("GET", "/api/admin/crm?q=Mona", cookie=admin_cookie)
row = next((r for r in crm["items"] if r["id"] == m_id), None) if st == 200 else None
check("CRM row: PACK_LOW (1 session left) after today's visits, 90-day visits counted, WhatsApp links ready (incl. Arabic)", row and row["status"] == "PACK_LOW" and row["visits90"] >= 4 and row["activePack"] and row["activePack"]["remaining"] == 1 and "1 session left" in urllib.request.unquote(row["whatsapp"]["lowPack"]) and row["whatsapp"]["general"].startswith("https://wa.me/2010") and "Sportive" in urllib.request.unquote(row["whatsapp"]["arabic"]) and row["tier"]["key"] == "BRONZE", f"{st} {row}")
st, crm_all, _ = call("GET", "/api/admin/crm", cookie=admin_cookie)
check("CRM counts every status", st == 200 and set(crm_all["counts"]) == {"NEW", "REGULAR", "PACK_LOW", "AT_RISK", "CHURNED"} and crm_all["counts"]["PACK_LOW"] >= 1, f"{st} {crm_all.get('counts')}")
st, ml, _ = call("POST", f"/api/admin/patients/{m_id}/member-link", cookie=admin_cookie)
check("front desk creates a fresh wallet link", st == 201 and "/m/" in ml["url"], f"{st} {ml}")
st, hdr = get_no_redirect("/m/" + ml["url"].rsplit("/m/", 1)[1])
check("the new wallet link opens the wallet", st == 302 and (hdr.get("Location") or "").endswith("/portal/wallet") and cookie_of(hdr), f"{st} {hdr.get('Location')}")
st, desk, _ = call("POST", "/api/admin/members", {"fullName": "Desk Member", "phone": "011" + phone_digits}, cookie=admin_cookie)
check("front desk signs up a phone-only member -> link to send", st == 201 and desk["user"]["memberCode"].startswith("SHM-") and "/m/" in desk["link"] and desk["user"]["joinedVia"] == "counter", f"{st} {desk}")

# the member adds an email and password, then signs in the usual way
m_email = f"mona-{tag}@example.com"
st, sp, hdr = call("POST", "/api/me/set-password", {"email": m_email, "password": PW}, cookie=link_cookie)
fresh = cookie_of(hdr)
check("member sets email + password -> fresh cookie, old wallet link dead", st == 200 and fresh and get_no_redirect("/m/" + token)[1].get("Location", "").find("link=expired") > 0, f"{st} {sp}")
st, lg, lgb = login(m_email, PW)
check("member signs in with the password, lands on the wallet", st == 200 and lg and lgb["redirectTo"] == "/portal/wallet", f"{st} {lgb}")
st, sp2, _ = call("POST", "/api/me/set-password", {"email": m_email, "password": PW}, cookie=lg)
check("set-password refused once a password exists -> 409", st == 409, f"{st} {sp2}")
st, w8, _ = call("GET", "/api/me/wallet", cookie=lg)
check("wallet now says the member has a password", st == 200 and w8["member"]["hasPassword"] is True and w8["member"]["email"] == m_email, f"{st} {w8.get('member')}")
st, prof, _ = call("PATCH", "/api/me/profile", {"fullName": "Mona M. Member", "preferredBranch": "ALMAZA_BAY"}, cookie=lg)
check("member updates their profile", st == 200 and prof["fullName"] == "Mona M. Member" and prof["preferredBranch"] == "ALMAZA_BAY", f"{st} {prof}")

# ============================================================================================
# 6. team roles: staff can scan, cannot administer
# ============================================================================================
s_email = f"staff-{tag}@example.com"
st, team, _ = call("POST", "/api/admin/team", {"fullName": "Front Desk", "email": s_email, "role": "STAFF", "preferredBranch": "SHEIKH_ZAYED"}, cookie=admin_cookie)
check("admin creates a staff account with an invitation", st == 201 and team["user"]["role"] == "STAFF" and "/welcome?token=" in team["invite"]["url"], f"{st} {team}")
inv_token = team["invite"]["url"].split("token=", 1)[1]
st, acc, hdr = call("POST", "/api/auth/invite", {"token": inv_token, "password": PW})
staff_cookie = cookie_of(hdr)
check("staff accepts the invitation -> home is the scanner", st == 200 and staff_cookie and acc["redirectTo"] == "/admin/scanner", f"{st} {acc}")
st, sfeed, _ = call("GET", "/api/admin/scanner/feed", cookie=staff_cookie)
st2, slog, _ = call("POST", "/api/admin/scanner/action", {"action": "LOG_SESSION", "memberId": m_id, "type": "PHYSIOTHERAPY", "paid": False}, cookie=staff_cookie)
check("staff can use the scanner (practitioner defaults to their name)", st == 200 and st2 == 201 and slog["auditId"], f"{st} {st2} {slog}")
st, s_sess, _ = call("GET", f"/api/admin/sessions?patientId={m_id}&unpaid=1", cookie=staff_cookie)
unpaid_id = next((x["id"] for x in s_sess["items"] if x["id"] == slog["details"]["sessionId"]), None) if st == 200 else None
check("the unpaid walk-in appears in 'to be paid' for staff", st == 200 and unpaid_id and s_sess["items"][0]["practitioner"] == "Front Desk", f"{st} {s_sess}")
st, pay, _ = call("POST", "/api/admin/scanner/action", {"action": "CONFIRM_PAYMENT", "sessionId": unpaid_id, "amountPaid": 999, "paymentMethod": "INSTAPAY"}, cookie=staff_cookie)
check("staff confirms the payment from the scanner", st == 201 and pay["details"]["paid"] is True and "Payment recorded" in pay["message"], f"{st} {pay}")
st, undo_admin, _ = call("POST", f"/api/admin/scanner/undo/{slog['auditId']}", cookie=admin_cookie)
check("an admin can undo a staff action", st == 200, f"{st} {undo_admin}")
st, undo_staff, _ = call("POST", f"/api/admin/scanner/undo/{r5['auditId']}", cookie=staff_cookie)
check("staff cannot undo someone else's action -> 403", st == 403, f"{st} {undo_staff}")
forbidden = {p: call("GET", p, cookie=staff_cookie)[0] for p in ["/api/admin/team", "/api/admin/loyalty/settings", "/api/admin/activity", "/api/admin/export/patients", "/api/admin/integrations/keys"]}
check("staff is refused the admin-only API (403)", all(v == 403 for v in forbidden.values()), forbidden)
st, hdr = get_no_redirect("/admin/team", cookie=staff_cookie)
check("staff opening an admin page is sent to the scanner", st in (302, 307) and (hdr.get("Location") or "").endswith("/admin/scanner"), f"{st} {hdr.get('Location')}")
st, hdr = get_no_redirect("/admin/scanner", cookie=staff_cookie)
check("the scanner page renders for staff", st == 200, st)
st, self_demote, _ = call("PATCH", f"/api/admin/team/{adm['user']['id']}", {"role": "STAFF"}, cookie=admin_cookie)
check("an admin cannot demote themselves -> 409", st == 409, f"{st} {self_demote}")
st, promote, _ = call("PATCH", f"/api/admin/team/{team['user']['id']}", {"isActive": False}, cookie=admin_cookie)
check("admin deactivates the staff account -> their session stops", st == 200 and promote["isActive"] is False and call("GET", "/api/admin/scanner/feed", cookie=staff_cookie)[0] == 401, f"{st} {promote}")

# ============================================================================================
# 7. exports, push, v1 packs
# ============================================================================================
st, csv, hdr = call("GET", "/api/admin/export/patients", cookie=admin_cookie)
check("patients CSV: attachment with member codes", st == 200 and "text/csv" in hdr.get("Content-Type", "") and "attachment" in hdr.get("Content-Disposition", "") and "memberCode" in csv and m_code in csv, f"{st} {hdr.get('Content-Type')} {str(csv)[:100]}")
st, csv2, _ = call("GET", "/api/admin/export/packs", cookie=admin_cookie)
check("packs CSV lists the EMS pack", st == 200 and ems4["name"] in csv2, f"{st} {str(csv2)[:200]}")
st, nocsv, _ = call("GET", "/api/admin/export/secrets", cookie=admin_cookie)
check("unknown export -> 404", st == 404, st)
st, act, _ = call("GET", "/api/admin/activity?action=export.downloaded", cookie=admin_cookie)
check("exports are in the activity log", st == 200 and act["total"] >= 2, f"{st} {act.get('total')}")
st, push, _ = call("POST", "/api/admin/push", {"title": "Hello", "body": "Double points this weekend", "segment": "ALL"}, cookie=admin_cookie)
check("push without keys -> 404 explaining the setup", st == 404 and "WEB_PUSH" in push["error"], f"{st} {push}")

st, k, _ = call("POST", "/api/admin/integrations/keys", {"name": f"Packs test {tag}", "scopes": ["loyalty:read", "loyalty:write", "patients:read"]}, cookie=admin_cookie)
KEY = {"Authorization": "Bearer " + k["key"]}
st, v1, _ = call("GET", f"/api/v1/packs?patientId={m_id}", headers=KEY)
check("v1: list a member's packs", st == 200 and v1["total"] >= 1 and v1["items"][0]["patient"]["memberCode"] == m_code and "remaining" in v1["items"][0], f"{st} {v1}")
st, v1s, _ = call("POST", "/api/v1/packs", {"patientId": m_id, "name": "Cupping · 3 sessions", "type": "CUPPING", "sessions": 3, "priceEgp": 2500, "paid": True, "paymentMethod": "CARD"}, headers=KEY)
check("v1: record a custom pack sold elsewhere", st == 201 and v1s["pack"]["totalSessions"] == 3 and v1s["pack"]["remaining"] == 3, f"{st} {v1s}")
st, v1p, _ = call("GET", f"/api/v1/patients/{m_id}", headers=KEY)
check("v1: patient payload carries memberCode, stamps and last visit", st == 200 and v1p["patient"]["memberCode"] == m_code and "stampCount" in v1p["patient"] and v1p["patient"]["lastVisitAt"], f"{st} {v1p}")
st, spec, _ = call("GET", "/api/v1/openapi.json")
check("openapi lists /packs and the Pack schema", st == 200 and "/packs" in spec["paths"] and "Pack" in spec["components"]["schemas"] and "stampcard.completed" in spec["x-webhook-events"], f"{st}")
call("DELETE", f"/api/admin/integrations/keys/{k['apiKey']['id']}", cookie=admin_cookie)

# restore the settings the run changed
call("PUT", "/api/admin/loyalty/settings", {"stampCardSize": 8}, cookie=admin_cookie)
for oid in (offer["id"], gold["id"]):
    call("DELETE", f"/api/admin/partners/{oid}", cookie=admin_cookie)

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
if failed:
    print("FAILED:", *failed, sep="\n  - ")
    sys.exit(1)
