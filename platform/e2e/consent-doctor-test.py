"""End-to-end checks for the doctor role (procedures without payments), the treatment consent
(sign, review, the member sees the decision), the house rules and the public programme feed.
Usage: consent-doctor-test.py http://127.0.0.1:3100 <admin email> <admin password>"""
import json
import sys
import urllib.error
import urllib.request
import uuid

BASE = sys.argv[1].rstrip("/")
ADMIN_EMAIL, ADMIN_PASSWORD = sys.argv[2], sys.argv[3]
PW = "Doctor-Test-Password-2026!"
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


def page(path, cookie=None):
    """GET a page without following redirects: (status, location, body)."""
    opener = urllib.request.build_opener(NoRedirect)
    req = urllib.request.Request(BASE + path, method="GET")
    if cookie:
        req.add_header("Cookie", f"sh_session={cookie}")
    try:
        with opener.open(req, timeout=60) as res:
            return res.status, None, res.read().decode(errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Location"), e.read().decode(errors="replace")


def cookie_of(headers, name="sh_session"):
    for h in headers.get_all("Set-Cookie") or []:
        if h.startswith(name + "="):
            return h.split(";", 1)[0].split("=", 1)[1]
    return None


def check(name, condition, info=""):
    results.append((name, bool(condition)))
    print(("PASS " if condition else "FAIL ") + name + (f"  [{str(info)[:300]}]" if info and not condition else ""))


def shows_amount(body):
    """The paid amount logged below (9137 EGP), in any format the page might print it."""
    return "9137" in body or "9,137" in body or "٩١٣٧" in body


PAYMENT_KEYS = {"paidAt", "amountPaid", "paymentMethod", "isComplimentary", "coursePackId", "coursePack"}
tag = uuid.uuid4().hex[:6]

# --- public: house rules, the disclaimer and the programme feed ------------------------------
st, _, body = page("/house-rules")
check("house rules page is public", st == 200 and "House rules" in body and "24 hours" in body, st)
st, _, body = page("/house-rules?lang=ar")
check("house rules page has Arabic", st == 200 and "قواعد" in body, st)
st, _, body = page("/join")
check("join page shows the house-rules disclaimer", st == 200 and "By proceeding, you agree to Sportive Hub" in body and "/house-rules" in body, st)
st, _, body = page("/register")
check("email sign-up shows the house-rules disclaimer", st == 200 and "By proceeding, you agree to Sportive Hub" in body, st)

st, prog, hdr = call("GET", "/api/loyalty/programme", headers={"Origin": "https://sportive-hub.com"})
check("programme feed is public", st == 200 and isinstance(prog.get("rewards"), list) and "sessionPoints" in prog, f"{st} {prog}")
check("programme feed allows the website origin", hdr.get("Access-Control-Allow-Origin") == "https://sportive-hub.com", dict(hdr))
check("programme feed exposes no ids or stock", all(set(r) == {"name", "description", "cost", "minTier"} for r in prog.get("rewards", [])), prog)
st, _, hdr = call("GET", "/api/loyalty/programme", headers={"Origin": "https://evil.example"})
check("programme feed does not allow other origins", st == 200 and hdr.get("Access-Control-Allow-Origin") is None, dict(hdr))

# --- admin creates a doctor ------------------------------------------------------------------
st, data, hdr = call("POST", "/api/auth/login", {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
admin = cookie_of(hdr)
check("admin signs in", st == 200 and admin, st)

doctor_email = f"doctor-{tag}@example.test"
st, team, _ = call("POST", "/api/admin/team", {"fullName": "Dr Test", "email": doctor_email, "role": "DOCTOR"}, cookie=admin)
check("admin creates a doctor account", st == 201 and team["user"]["role"] == "DOCTOR", f"{st} {team}")
token = team["invite"]["url"].split("token=", 1)[1]
st, acc, hdr = call("POST", "/api/auth/invite", {"token": token, "password": PW})
doctor = cookie_of(hdr)
check("doctor sets a password and lands on sessions", st == 200 and acc["redirectTo"] == "/admin/sessions", f"{st} {acc}")

# --- a member joins (agreeing to the house rules) and has a paid session -----------------------
phone = "+2010" + str(uuid.uuid4().int)[:8]
st, joined, hdr = call("POST", "/api/loyalty/join", {"fullName": "Consent Member", "phone": phone})
member = cookie_of(hdr)
member_id = joined["user"]["id"] if st == 201 else None
check("member joins", st == 201 and member, f"{st} {joined}")

st, paid, _ = call("POST", "/api/admin/sessions", {"patientId": member_id, "type": "PHYSIOTHERAPY", "startsAt": "2026-12-01T10:00:00+02:00", "status": "COMPLETED", "paid": True, "amountPaid": 9137, "paymentMethod": "CASH", "notes": "Lower back, week 1"}, cookie=admin)
check("admin logs a paid session", st == 201 and paid.get("amountPaid") == 9137, f"{st} {paid}")

# --- doctor: procedures yes, payments no -----------------------------------------------------
st, lst, _ = call("GET", f"/api/admin/sessions?patientId={member_id}", cookie=doctor)
items = lst.get("items", []) if st == 200 else []
check("doctor lists the member's sessions", st == 200 and len(items) >= 1, f"{st} {lst}")
check("doctor's session list has no payment fields", items and not any(PAYMENT_KEYS & set(i) for i in items), items[:1])
check("doctor sees procedure notes", any(i.get("notes") == "Lower back, week 1" for i in items), items[:1])

st, mine, _ = call("POST", "/api/admin/sessions", {"patientId": member_id, "type": "EMS", "startsAt": "2026-12-02T10:00:00+02:00", "paid": True, "amountPaid": 5, "isComplimentary": True}, cookie=doctor)
check("doctor books a session; payment input is ignored", st == 201 and not (PAYMENT_KEYS & set(mine)), f"{st} {mine}")
st, row, _ = call("GET", f"/api/admin/sessions?patientId={member_id}", cookie=admin)
booked = next((i for i in row.get("items", []) if i.get("id") == mine.get("id")), {})
check("the doctor's booking is unpaid and not complimentary", booked and booked.get("paidAt") is None and booked.get("amountPaid") is None and not booked.get("isComplimentary"), booked)

if mine.get("id"):
    st, upd, _ = call("PUT", f"/api/admin/sessions/{mine['id']}", {"paid": True, "amountPaid": 1, "status": "COMPLETED"}, cookie=doctor)
    check("doctor updates a session without payment fields coming back", st == 200 and not (PAYMENT_KEYS & set(upd)) and upd.get("status") == "COMPLETED", f"{st} {upd}")
    st, row, _ = call("GET", f"/api/admin/sessions?patientId={member_id}", cookie=admin)
    after = next((i for i in row.get("items", []) if i.get("id") == mine["id"]), {})
    check("a doctor can't mark a session paid", after.get("paidAt") is None and after.get("amountPaid") is None, after)

st, det, _ = call("GET", f"/api/admin/patients/{member_id}", cookie=doctor)
check("doctor opens the patient's clinical record", st == 200 and det.get("fullName") == "Consent Member" and isinstance(det.get("sessions"), list), f"{st} {det}")
flat = json.dumps(det)
check("the clinical record has no payments, points or packs", "amountPaid" not in flat and "paidAt" not in flat and "loyaltyPoints" not in flat and "coursePack" not in flat, flat[:300])

for path in ["/api/admin/scanner/feed", "/api/admin/packs", "/api/admin/overview", "/api/admin/export/sessions", "/api/admin/loyalty/settings", "/api/admin/team"]:
    st, _, _ = call("GET", path, cookie=doctor)
    check(f"doctor is refused {path}", st in (403, 404, 405), st)
st, _, _ = call("POST", "/api/admin/patients", {"fullName": "No", "email": f"no-{tag}@example.test"}, cookie=doctor)
check("doctor can't create patients", st == 403, st)

st, loc, body = page(f"/admin/sessions?patientId={member_id}", doctor)
check("doctor's sessions page loads", st == 200 and "Sessions" in body, st)
check("doctor's sessions page shows no payment column", ">Payment<" not in body and "To be paid" not in body and not shows_amount(body), st)
st, loc, _ = page("/admin/scanner", doctor)
check("doctor is sent away from the scanner", st in (302, 303, 307, 308) and loc and "/admin/sessions" in loc, f"{st} {loc}")
st, loc, _ = page("/admin/loyalty", doctor)
check("doctor is sent away from loyalty", st in (302, 303, 307, 308), f"{st} {loc}")
st, _, body = page(f"/admin/patients/{member_id}", doctor)
check("doctor's patient page shows procedures, not payments", st == 200 and "Sessions and procedures" in body and "Lower back, week 1" in body and not shows_amount(body), st)

# --- staff can see payments still ------------------------------------------------------------
st, _, body = page(f"/admin/sessions?patientId={member_id}", admin)
check("admin's sessions page still shows payments", st == 200 and ">Payment<" in body and shows_amount(body), st)

# --- consent: sign, review, the member sees it ---------------------------------------------
st, w, _ = call("GET", "/api/me/wallet", cookie=member)
check("wallet shows no consent yet", st == 200 and w.get("consent") is None, f"{st} {w.get('consent') if isinstance(w, dict) else w}")
st, bad, _ = call("POST", "/api/me/consent", {"signedName": "Consent Member", "agree": False}, cookie=member)
check("consent needs the agree box", st == 422, f"{st} {bad}")
st, signed, _ = call("POST", "/api/me/consent", {"signedName": "Consent Member", "healthNotes": "Old knee injury", "agree": True}, cookie=member)
consent_id = signed["consent"]["id"] if st == 201 else None
check("member signs the consent", st == 201 and signed["consent"]["status"] == "PENDING", f"{st} {signed}")
st, again, _ = call("POST", "/api/me/consent", {"signedName": "Consent Member", "agree": True}, cookie=member)
check("signing twice while pending is refused", st == 409, f"{st} {again}")
st, w, _ = call("GET", "/api/me/wallet", cookie=member)
check("wallet shows the consent waiting for review", st == 200 and (w.get("consent") or {}).get("status") == "PENDING", w.get("consent"))

st, q, _ = call("GET", "/api/admin/consents?status=PENDING", cookie=doctor)
check("doctor sees it in the review queue", st == 200 and any(c["id"] == consent_id for c in q.get("items", q if isinstance(q, list) else [])), f"{st} {str(q)[:200]}")
st, _, _ = call("POST", f"/api/admin/consents/{consent_id}", {"decision": "DECLINED"}, cookie=doctor)
check("sending back needs a note", st == 422, st)
st, dec, _ = call("POST", f"/api/admin/consents/{consent_id}", {"decision": "DECLINED", "note": "Please add your medication"}, cookie=doctor)
check("doctor sends it back with a note", st == 200 and dec["consent"]["status"] == "DECLINED", f"{st} {dec}")
st, w, _ = call("GET", "/api/me/wallet", cookie=member)
check("member sees the clinic's note in the wallet", (w.get("consent") or {}).get("reviewNote") == "Please add your medication", w.get("consent"))

st, signed, _ = call("POST", "/api/me/consent", {"signedName": "Consent Member", "healthNotes": "Old knee injury; ibuprofen", "agree": True}, cookie=member)
consent_id = signed["consent"]["id"] if st == 201 else None
check("member signs again after a send-back", st == 201, f"{st} {signed}")

# Front desk (staff) can't approve; doctor or admin can.
staff_email = f"desk-{tag}@example.test"
st, team, _ = call("POST", "/api/admin/team", {"fullName": "Desk Test", "email": staff_email, "role": "STAFF"}, cookie=admin)
st, acc, hdr = call("POST", "/api/auth/invite", {"token": team["invite"]["url"].split("token=", 1)[1], "password": PW})
desk = cookie_of(hdr)
st, _, _ = call("POST", f"/api/admin/consents/{consent_id}", {"decision": "APPROVED"}, cookie=desk)
check("front desk can't approve a consent", st == 403, st)
st, ap, _ = call("POST", f"/api/admin/consents/{consent_id}", {"decision": "APPROVED"}, cookie=doctor)
check("doctor approves", st == 200 and ap["consent"]["status"] == "APPROVED" and ap["consent"]["reviewedBy"]["fullName"] == "Dr Test", f"{st} {ap}")
st, _, _ = call("POST", f"/api/admin/consents/{consent_id}", {"decision": "DECLINED", "note": "x"}, cookie=admin)
check("a reviewed consent can't be reviewed again", st == 409, st)

st, w, _ = call("GET", "/api/me/wallet", cookie=member)
check("wallet shows the consent approved", (w.get("consent") or {}).get("status") == "APPROVED", w.get("consent"))
st, _, body = page("/portal/consent", member)
check("member's consent page shows approval", st == 200 and "Approved by the clinic" in body, st)
st, _, body = page("/portal/wallet", member)
check("member's wallet page shows the approval", st == 200 and "consent approved" in body.lower(), st)

st, _, body = page(f"/admin/patients/{member_id}", admin)
check("admin's patient page shows the consent card", st == 200 and "Treatment consent" in body and "Approved" in body, st)

# Paper form at the desk: staff records it for a doctor's review; a doctor's is approved at once.
phone2 = "+2010" + str(uuid.uuid4().int)[:8]
st, j2, _ = call("POST", "/api/loyalty/join", {"fullName": "Paper Member", "phone": phone2})
p2 = j2["user"]["id"]
st, rec, _ = call("POST", f"/api/admin/patients/{p2}/consent", {"signedName": "Paper Member"}, cookie=desk)
check("front desk records a paper form for review", st == 201 and rec["consent"]["status"] == "PENDING" and rec["consent"]["method"] == "DESK", f"{st} {rec}")
st, rec, _ = call("POST", f"/api/admin/patients/{p2}/consent", {"signedName": "Paper Member"}, cookie=doctor)
check("a doctor's paper form is approved at once", st == 201 and rec["consent"]["status"] == "APPROVED", f"{st} {rec}")

st, _, _ = call("POST", "/api/me/consent", {"signedName": "Dr Test", "agree": True}, cookie=doctor)
check("team members don't sign the member consent", st == 403, st)

passed = sum(1 for _, ok in results if ok)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
