"""PEA-X probes for the reception sign-up journey. Usage: signup-probe.py http://127.0.0.1:3100 <admin email> <admin password>
Each check prints PASS/FAIL with its policy id. Uses synthetic numbers (+20 10 9xx xxxxx) and simulated client IPs."""
import json
import random
import re
import sys
import urllib.error
import urllib.request

BASE = sys.argv[1].rstrip("/")
EMAIL, PASSWORD = sys.argv[2], sys.argv[3]
results = []


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


opener = urllib.request.build_opener(NoRedirect)


def call(method, path, body=None, cookie=None, ip=None, headers=None):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None, method=method)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    req.add_header("Origin", BASE)
    if cookie:
        req.add_header("Cookie", f"sh_session={cookie}")
    req.add_header("X-Forwarded-For", ip or f"198.51.100.{random.randint(1, 254)}")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with opener.open(req, timeout=60) as res:
            raw = res.read()
            return res.status, raw, res.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers


def js(raw):
    try:
        return json.loads(raw)
    except Exception:
        return None


def cookie_of(headers):
    for h in headers.get_all("Set-Cookie") or []:
        if h.startswith("sh_session="):
            return h.split(";", 1)[0].split("=", 1)[1]
    return None


def check(cid, name, ok, info=""):
    ok = bool(ok)
    results.append((cid, ok))
    print(("PASS " if ok else "FAIL ") + f"[{cid}] {name}" + (f"  [{str(info)[:220]}]" if info and not ok else ""))


def text(raw):
    return re.sub(r"<!-- -->", "", raw.decode(errors="replace"))


def visible(raw):
    """What a person sees: the page without its scripts (Next.js ships hidden navigation data there)."""
    return re.sub(r"<script\b.*?</script>", "", text(raw), flags=re.S)


run = random.randint(100, 899)
def number(i):
    return f"0109{run:03d}{i:04d}"  # 11 digits, Egyptian mobile shape


def to_arabic(s):
    return s.translate(str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩"))


def to_persian(s):
    return s.translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))


st, raw, h = call("POST", "/api/auth/login", {"email": EMAIL, "password": PASSWORD})
admin = cookie_of(h)
check("authz.roles", "admin signs in", st == 200 and admin, st)

# --- join.qr: the reception QR lands on the form with the branch preselected, and joining works
st, raw, h = call("GET", "/join?source=qr&branch=ALMAZA_BAY")
page = text(raw)
check("join.qr", "QR join page carries the branch from the QR (no branch question)", st == 200 and re.search(r'<input[^>]*name="preferredBranch"[^>]*value="ALMAZA_BAY"|<input[^>]*value="ALMAZA_BAY"[^>]*name="preferredBranch"', page) and 'id="preferredBranch"' not in page, st)
check("join.qr", "the join form asks only name and mobile (no body-area or branch sections)", "What are you working on" not in page and "aria-pressed" not in page and "<select" not in page, "extra sections present")
st, raw, h = call("POST", "/api/loyalty/join", {"fullName": "PEA Probe QR", "phone": number(1), "preferredBranch": "ALMAZA_BAY", "source": "qr"})
body = js(raw) or {}
member = cookie_of(h)
user = (body.get("user") or {}) if isinstance(body, dict) else {}
check("join.qr", "joining from the QR creates the member, signs them in, goes to the wallet", st == 201 and member and body.get("redirectTo") == "/portal/wallet" and user.get("joinedVia") == "qr" and user.get("preferredBranch") == "ALMAZA_BAY", f"{st} {str(body)[:160]}")
check("join.phone_formats", "010… stored as +2010…", user.get("phone") == "+20" + number(1)[1:], user.get("phone"))
st, raw, _ = call("GET", "/portal/wallet", cookie=member)
check("join.qr", "the new member's wallet opens", st == 200 and "PEA Probe QR" in text(raw), st)

# --- join.phone_formats: every way people type the same number
formats = [
    ("+20 1x", lambda n: "+20 " + n[1:3] + " " + n[3:7] + " " + n[7:]),
    ("0020 1x", lambda n: "0020 " + n[1:]),
    ("+20 010", lambda n: "+20 " + n),
    ("20 1x", lambda n: "20" + n[1:]),
    ("dashed", lambda n: n[:3] + "-" + n[3:7] + "-" + n[7:]),
    ("arabic-indic", to_arabic),
    ("arabic-indic spaced", lambda n: to_arabic(n[:3] + " " + n[3:7] + " " + n[7:])),
    ("persian digits", to_persian),
]
for i, (label, fmt) in enumerate(formats, start=10):
    n = number(i)
    st, raw, _ = call("POST", "/api/loyalty/join", {"fullName": f"PEA Probe {label}", "phone": fmt(n), "source": "qr"})
    got = ((js(raw) or {}).get("user") or {}).get("phone")
    check("join.phone_formats", f"'{label}' joins as +20{n[1:]}", st == 201 and got == "+20" + n[1:], f"{st} got={got} {(js(raw) or {}).get('error', '')}")

st, raw, _ = call("POST", "/api/loyalty/join", {"fullName": "PEA Probe junk", "phone": "12345678x", "source": "qr"})
err = js(raw) or {}
check("join.phone_formats", "junk number rejected with a field message", st == 422 and any(i.get("path") == "phone" for i in (err.get("details") or err.get("issues") or [])), f"{st} {err}")
phone_msg = next((i.get("message", "") for i in (err.get("details") or err.get("issues") or []) if i.get("path") == "phone"), "")
check("join.arabic", "the invalid-number message has Arabic too", bool(re.search(r"[؀-ۿ]", phone_msg)), phone_msg)

# --- join.duplicate: same person, a different way of typing
for label, fmt in [("same", lambda n: n), ("+20 010", lambda n: "+20 " + n), ("0020", lambda n: "0020" + n[1:]), ("arabic", to_arabic)]:
    st, raw, _ = call("POST", "/api/loyalty/join", {"fullName": "PEA Probe dup", "phone": fmt(number(1)), "source": "qr"})
    check("join.duplicate", f"re-joining as '{label}' is refused as already a member (409)", st == 409, f"{st} {(js(raw) or {}).get('error', '')}")

# --- join.shared_network: one clinic Wi-Fi
wifi = f"203.0.113.{random.randint(1, 254)}"
codes = []
for i in range(40):
    st, raw, _ = call("POST", "/api/loyalty/join", {"fullName": f"PEA Wifi {i}", "phone": number(100 + i), "source": "qr"}, ip=wifi)
    codes.append(st)
blocked = [i + 1 for i, c in enumerate(codes) if c == 429]
check("join.shared_network", "40 clients on one Wi-Fi can all join within the hour", not blocked and all(c == 201 for c in codes), f"first 429 at client #{blocked[0]}" if blocked else codes)

# --- join.staff_preview: staff (or the Try it button) opening the join link
st, raw, h = call("GET", "/join?source=qr&branch=SHEIKH_ZAYED", cookie=admin)
page = text(raw)
check("join.staff_preview", "signed-in staff see the join form (preview), not a redirect", st == 200 and 'id="phone"' in page and re.search(r"preview|signed in as", page, re.I), f"{st} -> {h.get('Location')}")
st, raw, h = call("GET", "/join?source=qr", cookie=member)
check("join.qr", "an existing member scanning the join QR lands on their wallet", st in (302, 303, 307, 308) and "/portal" in (h.get("Location") or ""), f"{st} {h.get('Location')}")

# --- join.arabic: one language at a time
st, raw, _ = call("GET", "/join?source=qr&branch=SHEIKH_ZAYED", headers={"Accept-Language": "en-GB,en;q=0.9"})
page = visible(raw)
check("join.arabic", "an English phone gets the join page in English only", "Join Sportive Hub rewards" in page and "انضم لمكافآت" not in page and "رقم الموبايل" not in page, "Arabic mixed into the English page")
st, raw, _ = call("GET", "/join?source=qr&branch=SHEIKH_ZAYED&lang=ar")
page = visible(raw)
for label, pattern in [("title", r"انضم لمكافآت"), ("name label", r"اسمك"), ("mobile label", r"رقم الموبايل"), ("button", r"انضم وافتح محفظتك")]:
    check("join.arabic", f"the Arabic page shows the Arabic {label}", bool(re.search(pattern, page)), "missing")
check("join.arabic", "the Arabic page shows no English copy", "Join Sportive Hub rewards" not in page and "Mobile number" not in page, "English mixed into the Arabic page")
st, raw, _ = call("GET", "/join?source=qr&branch=SHEIKH_ZAYED", headers={"Accept-Language": "ar-EG,ar;q=0.9,en;q=0.8"})
check("join.arabic", "a phone set to Arabic gets the Arabic page without tapping anything", "انضم لمكافآت" in visible(raw) and "Join Sportive Hub rewards" not in visible(raw), "not Arabic")

# --- checkin.signed_out: a room QR on a phone that is not signed in
room = "/portal/wallet?checkin=SHEIKH_ZAYED&room=3&via=qr"
st, raw, h = call("GET", room)
loc = h.get("Location") or ""
check("checkin.signed_out", "signed-out room scan goes to sign-in, keeping the check-in", st in (302, 303, 307, 308) and "checkin" in loc, f"{st} {loc}")
if loc:
    path = re.sub(r"^https?://[^/]+", "", loc)
    st, raw, _ = call("GET", path)
    page = text(raw)
    check("checkin.signed_out", "the sign-in page explains the wallet-link / front-desk path for passwordless members", bool(re.search(r"wallet link", page, re.I)) and bool(re.search(r"front desk|reception", page, re.I)) and re.search(r"check", page, re.I), "no check-in guidance")
    m = re.search(r'href="(/join\?[^"]*)"', page.replace("&amp;", "&"))
    check("checkin.signed_out", "the sign-in page offers 'join' that continues to this room's check-in", bool(m) and "checkin" in (m.group(1) if m else ""), m.group(1) if m else "no join link with next")
    if m:
        st, raw, _ = call("GET", m.group(1))
        page = text(raw)
        check("checkin.signed_out", "that join page carries the check-in destination", st == 200 and "checkin" in page, st)

# --- checkin.room: signed-in member checks in
st, raw, _ = call("GET", room, cookie=member)
check("checkin.room", "signed-in member opens the room QR: wallet renders with the check-in ready", st == 200 and re.search(r'room\\?":3', text(raw)) and re.search(r'branch\\?":\\?"SHEIKH_ZAYED', text(raw)), st)
st, raw, _ = call("POST", "/api/me/checkin", {"branch": "SHEIKH_ZAYED", "room": 3, "via": "qr"}, cookie=member)
check("checkin.room", "confirming the check-in succeeds", st in (200, 201), f"{st} {raw[:160]}")
st, raw, _ = call("GET", "/api/admin/scanner/feed?branch=SHEIKH_ZAYED", cookie=admin)
feed = text(raw)
check("checkin.room", "the scanner's waiting list shows the member with room 3", st == 200 and "PEA Probe QR" in feed, st)

# --- authz
for path in ["/admin/qr", "/print/qr?kind=join", "/api/admin/qr?kind=join"]:
    st, raw, h = call("GET", path, cookie=member)
    check("authz.roles", f"a member cannot open {path}", st in (302, 303, 307, 308, 401, 403), st)
    st, raw, h = call("GET", path)
    check("authz.roles", f"signed out cannot open {path}", st in (302, 303, 307, 308, 401, 403), st)

# --- errors.branded
st, raw, _ = call("GET", "/this-page-is-not-here")
page = text(raw)
check("errors.branded", "unknown URL: 404 with the brand and a way back", st == 404 and re.search(r"/logo(-milk)?\.png", page) and re.search(r'href="/join', page) and "This page could not be found" not in page, f"{st} framework default" if "This page could not be found" in page else st)

passed = sum(1 for _, ok in results if ok)
print(f"\n{passed}/{len(results)} passed")
by = {}
for cid, ok in results:
    by.setdefault(cid, []).append(ok)
print(json.dumps({cid: f"{sum(v)}/{len(v)}" for cid, v in by.items()}))
sys.exit(0 if passed == len(results) else 1)
