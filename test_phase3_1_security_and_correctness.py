import os
import sys
import json
import time
import hmac
import hashlib
import urllib.request
import urllib.parse
from datetime import datetime, timezone, date

API_BASE = "http://127.0.0.1:8000/api/v1"

# Keys and credentials seeded in apply_migration_p3_1.py
KEY_ID_A = "amal_client_kbuild_01"
SECRET_A = "kbuild_sec_test_7f9a2b8e4d1c5036"

KEY_ID_B = "amal_client_marcellin_02"
SECRET_B = "marcellin_sec_test_a1b2c3d4e5f6"

BUYER_AUTH = ("buyer@kbuilders.in", "Buyer@Kbuild2026")

def api_request(method, endpoint, body_dict=None, headers=None):
    url = f"{API_BASE}{endpoint}"
    req_headers = {"Content-Type": "application/json"}
    if headers:
        req_headers.update(headers)
    
    data = None
    if body_dict is not None:
        if req_headers.get("Content-Type") == "application/x-www-form-urlencoded":
            data = urllib.parse.urlencode(body_dict).encode("utf-8")
        else:
            data = json.dumps(body_dict).encode("utf-8")
    
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req) as resp:
            content = resp.read().decode("utf-8")
            return resp.status, json.loads(content) if content else {}
    except urllib.error.HTTPError as e:
        err_content = e.read().decode("utf-8")
        try:
            return e.code, json.loads(err_content)
        except Exception:
            return e.code, err_content

def sign_payload(secret, body_dict, timestamp=None):
    raw_body = json.dumps(body_dict).encode("utf-8")
    ts = timestamp if timestamp is not None else int(time.time())
    signed_payload = f"{ts}.".encode("utf-8") + raw_body
    sig = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    return ts, sig, raw_body

print("=" * 80)
print("NANJILBUILDS — PHASE 3.1 CRITICAL SECURITY & CORRECTNESS VERIFICATION SUITE")
print("=" * 80)

test_results = []

def record_test(name, passed, detail=""):
    test_results.append({"name": name, "passed": passed, "detail": detail})
    status_str = "PASS" if passed else "FAIL"
    print(f"[{status_str}] {name} - {detail}")
    if not passed:
        raise AssertionError(f"Test failed: {name} -> {detail}")

# Login Buyer A
st, login_data = api_request("POST", "/auth/login", {"username": BUYER_AUTH[0], "password": BUYER_AUTH[1]}, headers={"Content-Type": "application/x-www-form-urlencoded"})
assert st == 200, f"Buyer login failed: {login_data}"
token_a = login_data["access_token"]
auth_header_a = {"Authorization": f"Bearer {token_a}"}

# Get Org A project and Org B project
st, projs_a = api_request("GET", "/projects", headers=auth_header_a)
assert len(projs_a) > 0, "Org A must have projects"
proj_a = projs_a[0]
print(f"Org A (Kanyakumari Builders) Project: {proj_a['name']} ({proj_a['project_code']})")

import sqlite3
db_file = os.path.abspath(os.path.join(os.path.dirname(__file__), "nanjilbuilds.db"))
conn = sqlite3.connect(f"file:{db_file}?mode=ro", uri=True)
cur = conn.cursor()
# Get Org B credential and its project
cur.execute("SELECT org_id FROM integration_credentials WHERE client_id=?", (KEY_ID_B,))
org_b_id = cur.fetchone()[0]
cur.execute("SELECT id, project_code, name, org_id FROM projects WHERE org_id = ? LIMIT 1", (org_b_id,))
proj_b_row = cur.fetchone()
conn.close()
assert proj_b_row, f"Org B ({org_b_id}) project must exist for cross-tenant testing"
proj_b = {"id": proj_b_row[0], "project_code": proj_b_row[1], "name": proj_b_row[2], "org_id": proj_b_row[3]}
print(f"Org B Project: {proj_b['name']} ({proj_b['project_code']}, Org: {proj_b['org_id']})")

# -------------------------------------------------------------
# TEST GROUP 1: WEBHOOK SECURITY (P0)
# -------------------------------------------------------------
print("\n--- GROUP 1: WEBHOOK SECURITY TESTS (P0) ---")

valid_body_a = {
    "external_indent_id": f"IND-TEST-A-{int(time.time() * 1000)}",
    "project_code": proj_a["project_code"],
    "title": "Security Verification Indent A",
    "site_address": "Main Site, Nagercoil",
    "delivery_date": "2026-12-30",
    "items": [{"material_name": "TMT Rebars 12mm", "quantity": 100, "unit": "kg"}]
}

# 1.1 Anonymous request rejected (401)
st, res = api_request("POST", "/amal/webhook/indent", valid_body_a)
record_test(
    "Anonymous request rejected",
    st == 401,
    f"HTTP {st}: {res.get('detail') if isinstance(res, dict) else res}"
)

# 1.2 Missing signature headers rejected (401)
st, res = api_request("POST", "/amal/webhook/indent", valid_body_a, headers={"X-Amal-Key-Id": KEY_ID_A})
record_test(
    "Missing signature header rejected",
    st == 401,
    f"HTTP {st}: {res.get('detail') if isinstance(res, dict) else res}"
)

# 1.3 Invalid signature rejected (401)
ts, valid_sig, raw_body = sign_payload(SECRET_A, valid_body_a)
bad_sig = "a" * 64
st, res = api_request(
    "POST",
    "/amal/webhook/indent",
    valid_body_a,
    headers={"X-Amal-Key-Id": KEY_ID_A, "X-Amal-Timestamp": str(ts), "X-Amal-Signature": bad_sig}
)
record_test(
    "Invalid signature rejected",
    st == 401,
    f"HTTP {st}: {res.get('detail') if isinstance(res, dict) else res}"
)

# 1.4 Expired timestamp rejected (>300s old) (401)
expired_ts = int(time.time()) - 360 # 6 minutes ago
ts_e, exp_sig, _ = sign_payload(SECRET_A, valid_body_a, timestamp=expired_ts)
st, res = api_request(
    "POST",
    "/amal/webhook/indent",
    valid_body_a,
    headers={"X-Amal-Key-Id": KEY_ID_A, "X-Amal-Timestamp": str(expired_ts), "X-Amal-Signature": exp_sig}
)
record_test(
    "Expired timestamp rejected (>300s)",
    st == 401,
    f"HTTP {st}: {res.get('detail') if isinstance(res, dict) else res}"
)

# 1.5 Future timestamp outside replay window (>300s into future) (401)
future_ts = int(time.time()) + 400
ts_f, fut_sig, _ = sign_payload(SECRET_A, valid_body_a, timestamp=future_ts)
st, res = api_request(
    "POST",
    "/amal/webhook/indent",
    valid_body_a,
    headers={"X-Amal-Key-Id": KEY_ID_A, "X-Amal-Timestamp": str(future_ts), "X-Amal-Signature": fut_sig}
)
record_test(
    "Future timestamp rejected (>300s ahead)",
    st == 401,
    f"HTTP {st}: {res.get('detail') if isinstance(res, dict) else res}"
)

# 1.6 Unknown integration key rejected (401)
ts_u, unk_sig, _ = sign_payload("some_random_secret_value_12345", valid_body_a)
st, res = api_request(
    "POST",
    "/amal/webhook/indent",
    valid_body_a,
    headers={"X-Amal-Key-Id": "amal_unknown_attacker_key", "X-Amal-Timestamp": str(ts_u), "X-Amal-Signature": unk_sig}
)
record_test(
    "Unknown integration key rejected",
    st == 401,
    f"HTTP {st}: {res.get('detail') if isinstance(res, dict) else res}"
)

# 1.7 Valid signature accepted for authorized integration (200)
ts_v, valid_sig, _ = sign_payload(SECRET_A, valid_body_a)
st, res_valid = api_request(
    "POST",
    "/amal/webhook/indent",
    valid_body_a,
    headers={"X-Amal-Key-Id": KEY_ID_A, "X-Amal-Timestamp": str(ts_v), "X-Amal-Signature": valid_sig}
)
record_test(
    "Valid signature accepted for authorized integration",
    st == 200 and res_valid.get("status") == "success",
    f"HTTP {st}: Requirement {res_valid.get('requirement_code')}"
)
created_amal_req_code = res_valid.get("requirement_code")

# 1.8 Cross-organization project creation rejected (403 Forbidden)
# Integration A attempts to create requirement on Org B's project!
cross_body = {
    "external_indent_id": f"IND-CROSS-ATTACK-{int(time.time() * 1000)}",
    "project_code": proj_b["project_code"], # Org B's project code!
    "title": "Cross Org Infiltration Attempt",
    "site_address": "Target Site",
    "items": [{"material_name": "Cement", "quantity": 50, "unit": "bags"}]
}
ts_c, cross_sig, _ = sign_payload(SECRET_A, cross_body) # Signed with Org A's key!
st, res_cross = api_request(
    "POST",
    "/amal/webhook/indent",
    cross_body,
    headers={"X-Amal-Key-Id": KEY_ID_A, "X-Amal-Timestamp": str(ts_c), "X-Amal-Signature": cross_sig}
)
record_test(
    "Cross-organization project injection rejected (403)",
    st == 403,
    f"HTTP {st}: {res_cross.get('detail') if isinstance(res_cross, dict) else res_cross}"
)

# 1.9 Duplicate external indent within the same integration is idempotent (200)
ts_dup, dup_sig, _ = sign_payload(SECRET_A, valid_body_a)
st, res_dup = api_request(
    "POST",
    "/amal/webhook/indent",
    valid_body_a,
    headers={"X-Amal-Key-Id": KEY_ID_A, "X-Amal-Timestamp": str(ts_dup), "X-Amal-Signature": dup_sig}
)
record_test(
    "Duplicate external indent within same integration is idempotent",
    st == 200 and res_dup.get("status") == "already_processed" and res_dup.get("requirement_code") == created_amal_req_code,
    f"HTTP {st}: status={res_dup.get('status')}"
)

# 1.10 Identical external IDs from different integrations do NOT incorrectly collide!
# Org B submits an indent with the EXACT SAME external_indent_id as Org A
shared_ext_id = valid_body_a["external_indent_id"]
body_b_shared = {
    "external_indent_id": shared_ext_id, # Same indent ID!
    "project_code": proj_b["project_code"], # Org B's project
    "title": "Org B Indent With Same External ID",
    "site_address": "Org B Site, Thuckalay",
    "delivery_date": "2026-12-10",
    "items": [{"material_name": "Steel Rebars", "quantity": 80, "unit": "kg"}]
}
ts_b, sig_b, _ = sign_payload(SECRET_B, body_b_shared)
st, res_b = api_request(
    "POST",
    "/amal/webhook/indent",
    body_b_shared,
    headers={"X-Amal-Key-Id": KEY_ID_B, "X-Amal-Timestamp": str(ts_b), "X-Amal-Signature": sig_b}
)
record_test(
    "Identical external IDs from different integrations do not collide",
    st == 200 and res_b.get("status") == "success" and res_b.get("requirement_code") != created_amal_req_code,
    f"HTTP {st}: Org B created requirement {res_b.get('requirement_code')} independently!"
)

# -------------------------------------------------------------
# TEST GROUP 2: REQUIREMENT CODE DATE SEMANTICS (P1)
# -------------------------------------------------------------
print("\n--- GROUP 2: REQUIREMENT CODE DATE SEMANTICS (P1) ---")

today_utc_str = datetime.now(timezone.utc).strftime("%Y%m%d")
expected_prefix = f"REQ-{today_utc_str}-"
print(f"Current UTC Date Prefix Expected: {expected_prefix}")

# 2.1 Builder-created requirement code uses creation date even with future delivery date
builder_payload_future = {
    "project_id": proj_a["id"],
    "title": "Builder Req with Future Delivery Date",
    "delivery_address": "Test Site 22",
    "delivery_date": "2026-12-31", # Future delivery date in December!
    "items": [{"material_name": "Ultratech Cement", "quantity": 40, "unit": "Bags"}]
}
st, res_bld_fut = api_request("POST", "/procurement/requirements", builder_payload_future, headers=auth_header_a)
code_bld_fut = res_bld_fut.get("requirement_code")
record_test(
    "Builder requirement uses UTC creation date (not future delivery date)",
    st == 200 and code_bld_fut.startswith(expected_prefix) and "20261231" not in code_bld_fut,
    f"delivery_date='2026-12-31' -> requirement_code='{code_bld_fut}' (starts with {expected_prefix})"
)

# 2.2 Builder-created requirement code with omitted delivery date uses creation date
builder_payload_none = {
    "project_id": proj_a["id"],
    "title": "Builder Req with Omitted Delivery Date",
    "delivery_address": "Test Site 23",
    "items": [{"material_name": "Ultratech Cement", "quantity": 25, "unit": "Bags"}]
}
st, res_bld_none = api_request("POST", "/procurement/requirements", builder_payload_none, headers=auth_header_a)
code_bld_none = res_bld_none.get("requirement_code")
record_test(
    "Builder requirement with omitted delivery date uses creation date",
    st == 200 and code_bld_none.startswith(expected_prefix),
    f"delivery_date=None -> requirement_code='{code_bld_none}'"
)

# 2.3 Amal-created requirement code uses creation date even with future delivery date
amal_payload_fut = {
    "external_indent_id": f"IND-FUT-{int(time.time() * 1000)}",
    "project_code": proj_a["project_code"],
    "title": "Amal Req with Future Delivery Date",
    "site_address": "Amal Delivery Site",
    "delivery_date": "2026-12-28", # Future delivery date
    "items": [{"material_name": "Structural Steel", "quantity": 150, "unit": "kg"}]
}
ts_af, sig_af, _ = sign_payload(SECRET_A, amal_payload_fut)
st, res_amal_fut = api_request(
    "POST",
    "/amal/webhook/indent",
    amal_payload_fut,
    headers={"X-Amal-Key-Id": KEY_ID_A, "X-Amal-Timestamp": str(ts_af), "X-Amal-Signature": sig_af}
)
code_amal_fut = res_amal_fut.get("requirement_code")
record_test(
    "Amal requirement uses UTC creation date (not future delivery date)",
    st == 200 and code_amal_fut.startswith(expected_prefix) and "20261228" not in code_amal_fut,
    f"delivery_date='2026-12-28' -> requirement_code='{code_amal_fut}' (starts with {expected_prefix})"
)

# 2.4 Sequential uniqueness and collision safety across rapid requests
created_codes = set()
for i in range(5):
    p = {
        "project_id": proj_a["id"],
        "title": f"Rapid Sequential Req #{i+1}",
        "delivery_address": "Site Rapid",
        "items": [{"material_name": "Sand", "quantity": 10, "unit": "Tons"}]
    }
    st, r = api_request("POST", "/procurement/requirements", p, headers=auth_header_a)
    assert st == 200
    c = r["requirement_code"]
    assert c not in created_codes, f"Collision detected: {c}"
    created_codes.add(c)
record_test(
    "Sequential unique requirement codes produced",
    len(created_codes) == 5,
    f"5 rapid requirements generated distinct sequential codes: {sorted(list(created_codes))}"
)

# -------------------------------------------------------------
# TEST GROUP 3: REGRESSION CHECKS
# -------------------------------------------------------------
print("\n--- GROUP 3: REGRESSION CHECKS ---")

# 3.1 Auth & Role permissions
st, auth_err = api_request("GET", "/projects", headers={"Authorization": "Bearer bad_token_12345"})
record_test("Invalid bearer token rejected", st == 401, f"HTTP {st}")

# 3.2 Catalogue Materials search
st, cat_res = api_request("GET", "/catalogue/materials?q=cement&limit=5")
record_test(
    "Catalogue materials search functional",
    st == 200 and cat_res.get("total", 0) > 0,
    f"HTTP {st}: Total cement matches = {cat_res.get('total')}"
)

# 3.3 Vendor related search
st, vnd_res = api_request("GET", "/vendors?limit=5")
record_test(
    "Vendor directory listing functional",
    st == 200 and len(vnd_res.get("items", [])) > 0,
    f"HTTP {st}: Retrieved {len(vnd_res.get('items', []))} vendors"
)

# 3.4 Builder metrics dashboard
st, metrics_res = api_request("GET", "/procurement/builder/metrics", headers=auth_header_a)
metrics_data = metrics_res.get("metrics", {})
record_test(
    "Builder metrics dashboard operational",
    st == 200 and "active_projects" in metrics_data,
    f"HTTP {st}: active_projects={metrics_data.get('active_projects')}, purchase_requests={metrics_data.get('purchase_requests')}"
)

print("\n" + "=" * 80)
print(f"ALL {len(test_results)} TESTS PASSED WITH ZERO FAILURES!")
print("=" * 80)

# Save JSON results
with open("test_phase3_1_results.json", "w") as f:
    json.dump({"tests": test_results, "timestamp": datetime.now(timezone.utc).isoformat()}, f, indent=2)
