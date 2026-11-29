"""Privacy and data-quality probes: do-not-message, erase (webhooks withdrawn, re-import refused,
vouchers cancelled), phone validation on staff and API paths, and the branch / next-path checks.
Usage: privacy-probe.py http://localhost:3100 <admin email> <admin password>
Needs WEBHOOK_ALLOW_LOCAL=1 on the server (a webhook points at a closed local port)."""
import json
import random
import sys
import time
import urllib.error
import urllib.request

BASE = sys.argv[1].rstrip("/")
EMAIL, PASSWORD = sys.argv[2], sys.argv[3]
results = []


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


opener = urllib.request.build_opener(NoRedirect)


def call(method, path, body=None, cookie=None, headers=None, ip=None):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None, method=method)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    req.add_header("Origin", BASE)
    req.add_header("X-Forwarded-For", ip or f"198.51.100.{random.randint(1, 254)}")
    if cookie:
        req.add_header("Cookie", f"sh_session={cookie}")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with opener.open(req, timeout=60) as res:
            raw = res.read()
            return res.status, (json.loads(raw) if raw[:1] in (b"{", b"[") else raw.decode(errors="replace")), res.headers
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw), e.headers
        except Exception:
            return e.code, raw.decode(errors="replace"), e.headers


def cookie_of(headers):
    for h in headers.get_all("Set-Cookie") or []:
        if h.startswith("sh_session="):
            return h.split(";", 1)[0].split("=", 1)[1]
    return None


def check(name, ok, info=""):
    ok = bool(ok)
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name + (f"  [{str(info)[:220]}]" if not ok and info else ""))


run = random.randint(1000, 9999)
st, _, h = call("POST", "/api/auth/login", {"email": EMAIL, "password": PASSWORD})
admin = cookie_of(h)
check("admin signs in", st == 200 and admin, st)

# --- do-not-message, set by the member
st, body, h = call("POST", "/api/loyalty/join", {"fullName": f"Privacy Probe {run}", "phone": f"0101{run}{random.randint(100, 999)}", "source": "qr"})
member = cookie_of(h)
member_id = body["user"]["id"]
code = body["user"]["memberCode"]
st, body, _ = call("PATCH", "/api/me/profile", {"doNotMessage": True}, cookie=member)
check("a member turns on 'do not message' from their account", st == 200 and body.get("user", body).get("doNotMessage") is True, f"{st} {str(body)[:160]}")
st, crm, _ = call("GET", f"/api/admin/crm?q=Privacy+Probe+{run}", cookie=admin)
rows = crm.get("items") or crm.get("rows") or crm.get("members") or [] if isinstance(crm, dict) else []
row = next((r for r in rows if r.get("id") == member_id), None)
check("the CRM offers no WhatsApp buttons for them", row and row.get("doNotMessage") is True and not any((row.get("whatsapp") or {}).values()), str(row)[:200] if row else f"{st} not listed")
st, insp, _ = call("POST", "/api/admin/scanner/inspect", {"code": code}, cookie=admin)
check("the scanner card shows the preference", st == 200 and insp["member"]["doNotMessage"] is True, st)
st, body, _ = call("POST", f"/api/admin/patients/{member_id}/messages", {"doNotMessage": False}, cookie=admin)
check("the desk can allow messages again", st == 200 and body.get("patient", body).get("doNotMessage") is False, f"{st} {str(body)[:120]}")

# --- phones on staff and API paths
st, body, _ = call("PATCH", f"/api/admin/patients/{member_id}", {"phone": "010 9876 5432"}, cookie=admin)
check("staff phone edit is stored in the one form (+20…)", st == 200 and body.get("patient", body).get("phone") == "+201098765432", f"{st} {str(body)[:120]}")
st, body, _ = call("PATCH", f"/api/admin/patients/{member_id}", {"phone": "call me 0101"}, cookie=admin)
check("a junk phone from staff is refused with a field message", st == 422 and any(d.get("path") == "phone" for d in body.get("details", [])), f"{st} {str(body)[:120]}")

# --- erase: webhooks withdrawn, vouchers cancelled, re-import refused
st, k, _ = call("POST", "/api/admin/integrations/keys", {"name": f"Privacy probe {run}", "scopes": ["patients:read", "patients:write", "webhooks:manage"], "expiresInDays": 1}, cookie=admin)
KEY = {"Authorization": "Bearer " + k["key"]}
st, wh, _ = call("POST", "/api/v1/webhooks", {"name": "Closed port", "url": "http://127.0.0.1:9/hook", "events": ["patient.created", "patient.erased"]}, headers=KEY)
wh_id = wh["webhook"]["id"]
ext = f"probe-{run}"
email = f"privacy-{run}@example.test"
st, up, _ = call("POST", "/api/v1/patients", {"email": email, "fullName": "Erase Me", "phone": "011 2345 6789", "externalSource": "probe", "externalId": ext}, headers=KEY)
pid = up["patient"]["id"]
pcode = up["patient"]["memberCode"]
check("an API patient is created with its phone normalised", st in (200, 201) and up["patient"]["phone"] == "+201123456789", f"{st} {str(up)[:160]}")
time.sleep(1)
st, dl, _ = call("GET", f"/api/v1/webhooks/{wh_id}/deliveries", headers=KEY)
before = [d for d in dl.get("items", []) if d.get("event") == "patient.created"]
check("its patient.created delivery is queued for the webhook", len(before) >= 1, str(dl)[:160])
st, er, _ = call("POST", f"/api/admin/patients/{pid}/erase", {"confirm": pcode}, cookie=admin)
check("the admin erases that patient", st == 200, f"{st} {er}")
time.sleep(1)
st, dl, _ = call("GET", f"/api/v1/webhooks/{wh_id}/deliveries", headers=KEY)
created = [d for d in dl.get("items", []) if d.get("event") == "patient.created" and d["id"] in {b["id"] for b in before}]
text = json.dumps(created)
check("webhook payloads that carried the patient are withdrawn", created and "Erase Me" not in text and email not in text and "+201123456789" not in text, text[:240])
check("a patient.erased event is sent to connected systems", any(d.get("event") == "patient.erased" for d in dl.get("items", [])), [d.get("event") for d in dl.get("items", [])])
if created:
    st, rt, _ = call("POST", f"/api/v1/webhooks/deliveries/{created[0]['id']}/retry", headers=KEY)
    check("a withdrawn delivery cannot be re-sent", st == 409, f"{st} {rt}")
st, again, _ = call("POST", "/api/v1/patients", {"email": email, "fullName": "Erase Me", "externalSource": "probe", "externalId": ext}, headers=KEY)
check("the sync cannot re-import them by their external id", st == 409, f"{st} {str(again)[:160]}")
st, again, _ = call("POST", "/api/v1/patients", {"email": email, "fullName": "Erase Me"}, headers=KEY)
check("...nor by their email", st == 409, f"{st} {str(again)[:160]}")
st, rec, _ = call("GET", f"/api/admin/patients/{pid}", cookie=admin)
p = rec.get("patient", rec) if isinstance(rec, dict) else {}
check("the record keeps nothing identifying", p.get("fullName") == "Erased member" and p.get("email") is None and p.get("phone") is None and p.get("isActive") is False and p.get("externalId") is None, str(p)[:200])
call("DELETE", f"/api/v1/webhooks/{wh_id}", headers=KEY)
call("DELETE", f"/api/admin/integrations/keys/{k['apiKey']['id']}", cookie=admin)

# --- an admin can erase a member who was deactivated first
st, body, h = call("POST", "/api/loyalty/join", {"fullName": "Deactivated Probe", "phone": f"0121{run}{random.randint(100, 999)}", "source": "qr"})
did, dcode = body["user"]["id"], body["user"]["memberCode"]
call("PATCH", f"/api/admin/patients/{did}", {"isActive": False}, cookie=admin)
st, page, _ = call("GET", f"/admin/patients/{did}", cookie=admin)
check("a deactivated member still shows the erase card", st == 200 and "Delete at the member" in str(page), st)
st, er, _ = call("POST", f"/api/admin/patients/{did}/erase", {"confirm": dcode}, cookie=admin)
check("...and can be erased", st == 200, f"{st} {er}")

# --- branch and next-path checks
st, _, h = call("GET", "/checkin?branch=constructor&room=3")
check("/checkin ignores a branch that is not one of ours", st == 307 and h.get("Location") == "/portal/wallet", f"{st} {h.get('Location')}")
st, page, _ = call("GET", "/join?next=/portal/%2e%2e/m/abc")
check("join drops a next path that leaves /portal", st == 200 and "%2e%2e" not in str(page) and "/m/abc" not in str(page), st)

passed = sum(results)
print(f"\n{passed}/{len(results)} checks passed")
sys.exit(0 if passed == len(results) else 1)
