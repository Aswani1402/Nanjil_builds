import concurrent.futures
import json
import urllib.parse
import urllib.request
import uuid
import sys

BASE_URL = "http://127.0.0.1:8000/api/v1"

def api_post(endpoint, data=None, token=None, is_form=False, custom_headers=None):
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    
    if is_form:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
        body = urllib.parse.urlencode(data).encode()
    else:
        headers["Content-Type"] = "application/json"
        body = json.dumps(data).encode() if data is not None else None

    if custom_headers:
        headers.update(custom_headers)

    req = urllib.request.Request(f"{BASE_URL}{endpoint}", data=body, headers=headers, method="POST")
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode())

def api_get(endpoint, token=None):
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{BASE_URL}{endpoint}", headers=headers, method="GET")
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode())

def run_tests():
    print("=" * 70)
    print("NANJILBUILDS PHASE 3: PURCHASE REQUIREMENT CREATION VERIFICATION")
    print("=" * 70)

    # Login Org A
    login_a = api_post("/auth/login", {"username": "buyer@kbuilders.in", "password": "Buyer@Kbuild2026"}, is_form=True)
    token_a = login_a["access_token"]
    print(f"Logged in as Org A: {login_a['org_name']} (User: {login_a['email']})")

    # Get Org A projects
    projects_a = api_get("/projects", token=token_a)
    assert len(projects_a) > 0, "Org A must have at least one project"
    proj_a = projects_a[0]
    print(f"Using Org A Project: {proj_a['name']} ({proj_a['project_code']}, ID: {proj_a['id']})")

    # Get catalogue materials
    mat_search = api_get("/catalogue/materials?q=cement&limit=2")
    assert mat_search["total"] > 0, "Materials catalogue must contain items"
    mat1 = mat_search["items"][0]
    print(f"Found catalogue material 1: {mat1['name']} (ID: {mat1['id']})")

    # -------------------------------------------------------------
    # 1. Builder-created single-material requirement
    # -------------------------------------------------------------
    print("\n--- TEST 1: Builder-created Single-Material Requirement ---")
    payload_single = {
        "project_id": proj_a["id"],
        "title": "Foundation Cement Batch A",
        "delivery_address": proj_a["site_address"],
        "delivery_date": "2026-12-10",
        "items": [
            {
                "material_id": mat1["id"],
                "material_name": mat1["name"],
                "subcategory_name": mat1.get("subcategory_name", "Cement"),
                "quantity": 100,
                "unit": "Bags",
                "spec_notes": "53 Grade OPC fresh stock"
            }
        ]
    }
    res_single = api_post("/procurement/requirements", payload_single, token=token_a)
    print(f"Created Requirement: ID={res_single['requirement_id']}, Code={res_single['requirement_code']}")
    assert res_single["status"] == "success"
    assert res_single["requirement_code"].startswith("REQ-2026")

    # Verify detail
    detail_single = api_get(f"/procurement/requirements/{res_single['requirement_id']}", token=token_a)
    assert detail_single["requirement_code"] == res_single["requirement_code"]
    assert detail_single["source"] == "portal"
    assert detail_single["status"] == "submitted"
    assert len(detail_single["items"]) == 1
    assert detail_single["items"][0]["quantity"] == 100
    assert detail_single["items"][0]["unit"] == "Bags"
    print(f"[PASS] Test 1: Single-material requirement verified with code {res_single['requirement_code']}")

    # -------------------------------------------------------------
    # 2. Builder-created multi-material requirement
    # -------------------------------------------------------------
    print("\n--- TEST 2: Builder-created Multi-Material Requirement ---")
    payload_multi = {
        "project_id": proj_a["id"],
        "title": "Superstructure Consolidated Procurement: Cement, Steel, Blocks",
        "delivery_address": proj_a["site_address"],
        "delivery_date": "2026-12-15",
        "items": [
            {
                "material_id": mat1["id"],
                "material_name": mat1["name"],
                "subcategory_name": "Cement",
                "quantity": 250,
                "unit": "Bags",
                "spec_notes": "Grade 53 OPC"
            },
            {
                "material_name": "Fe550D TMT Reinforcement Steel 12mm",
                "subcategory_name": "Steel & Structural",
                "quantity": 8,
                "unit": "Tonnes",
                "spec_notes": "Primary producer with ISI certification"
            },
            {
                "material_name": "Solid Concrete Masonry Blocks 8-inch",
                "subcategory_name": "Bricks & Blocks",
                "quantity": 1200,
                "unit": "Nos",
                "spec_notes": "Compressive strength >= 5 N/mm2"
            }
        ]
    }
    res_multi = api_post("/procurement/requirements", payload_multi, token=token_a)
    print(f"Created Multi-Material Requirement: ID={res_multi['requirement_id']}, Code={res_multi['requirement_code']}")
    assert res_multi["requirement_code"] != res_single["requirement_code"]
    assert res_multi["items_count"] == 3

    detail_multi = api_get(f"/procurement/requirements/{res_multi['requirement_id']}", token=token_a)
    assert len(detail_multi["items"]) == 3
    subcats = [it["subcategory_name"] for it in detail_multi["items"]]
    assert "Steel & Structural" in subcats
    assert "Bricks & Blocks" in subcats
    print(f"[PASS] Test 2: Multi-material requirement verified across 3 distinct categories with code {res_multi['requirement_code']}")

    # -------------------------------------------------------------
    # 3. Requirement creation with invalid quantities (<= 0)
    # -------------------------------------------------------------
    print("\n--- TEST 3: Validation of Invalid Quantities (<= 0) ---")
    payload_bad_qty = {
        "project_id": proj_a["id"],
        "title": "Invalid Qty Requirement",
        "delivery_address": proj_a["site_address"],
        "items": [
            {
                "material_name": "Portland Slag Cement",
                "subcategory_name": "Cement",
                "quantity": 0, # Invalid <= 0
                "unit": "Bags"
            }
        ]
    }
    try:
        api_post("/procurement/requirements", payload_bad_qty, token=token_a)
        raise AssertionError("Validation failure: accepted quantity = 0")
    except urllib.error.HTTPError as e:
        assert e.code == 400, f"Expected 400, got {e.code}"
        err_msg = json.loads(e.read().decode())["detail"]
        print(f"Rejected quantity=0 with HTTP 400: '{err_msg}'")
        assert "greater than zero" in err_msg
    print("[PASS] Test 3: Successfully rejected invalid quantities (<= 0).")

    # -------------------------------------------------------------
    # 4. Invalid material selection
    # -------------------------------------------------------------
    print("\n--- TEST 4: Validation of Invalid Material ID ---")
    payload_bad_mat = {
        "project_id": proj_a["id"],
        "title": "Invalid Material Requirement",
        "delivery_address": proj_a["site_address"],
        "items": [
            {
                "material_id": "mat_NONEXISTENT_9999",
                "material_name": "Bogus Material",
                "quantity": 10,
                "unit": "Nos"
            }
        ]
    }
    try:
        api_post("/procurement/requirements", payload_bad_mat, token=token_a)
        raise AssertionError("Validation failure: accepted nonexistent material_id")
    except urllib.error.HTTPError as e:
        assert e.code == 400, f"Expected 400, got {e.code}"
        err_msg = json.loads(e.read().decode())["detail"]
        print(f"Rejected invalid material ID with HTTP 400: '{err_msg}'")
        assert "not found in catalogue" in err_msg
    print("[PASS] Test 4: Successfully rejected nonexistent material ID.")

    # -------------------------------------------------------------
    # 5. Invalid project selection
    # -------------------------------------------------------------
    print("\n--- TEST 5: Validation of Nonexistent Project Selection ---")
    payload_bad_proj = {
        "project_id": "prj_NONEXISTENT_0000",
        "title": "Invalid Project Requirement",
        "delivery_address": "Test Site",
        "items": [{"material_name": "Brick", "quantity": 100, "unit": "Nos"}]
    }
    try:
        api_post("/procurement/requirements", payload_bad_proj, token=token_a)
        raise AssertionError("Validation failure: accepted nonexistent project_id")
    except urllib.error.HTTPError as e:
        assert e.code == 404, f"Expected 404, got {e.code}"
        err_msg = json.loads(e.read().decode())["detail"]
        print(f"Rejected nonexistent project with HTTP 404: '{err_msg}'")
    print("[PASS] Test 5: Successfully rejected nonexistent project ID.")

    # -------------------------------------------------------------
    # 6. Cross-organisation access attempts
    # -------------------------------------------------------------
    print("\n--- TEST 6: Multi-Tenant Cross-Organisation Access Isolation ---")
    email_b = f"builder_cross_{uuid.uuid4().hex[:6]}@orbisinfra.com"
    reg_b = api_post("/auth/register", {
        "email": email_b,
        "password": "SecurePassword@2026",
        "full_name": "Orbis Infra Procurement Head",
        "org_name": "Orbis Infrastructure Ltd",
        "org_type": "builder",
        "role": "buyer"
    })
    token_b = reg_b["access_token"]
    print(f"Registered separate Org B: {reg_b['org_name']} (Token B obtained)")

    # Org B attempts to create requirement pointing to Org A's project
    payload_cross_proj = {
        "project_id": proj_a["id"],
        "title": "Malicious Cross-Org Requirement",
        "delivery_address": "Cross Org Site",
        "items": [{"material_name": "Cement", "quantity": 10, "unit": "Bags"}]
    }
    try:
        api_post("/procurement/requirements", payload_cross_proj, token=token_b)
        raise AssertionError("SECURITY VIOLATION: Org B created requirement under Org A's project!")
    except urllib.error.HTTPError as e:
        assert e.code == 404, f"Expected 404 Not Found, got {e.code}"
        print(f"Rejected cross-org project usage: HTTP {e.code} Not Found")

    # Org B attempts to read Org A's requirement
    try:
        api_get(f"/procurement/requirements/{res_single['requirement_id']}", token=token_b)
        raise AssertionError("SECURITY VIOLATION: Org B accessed Org A's requirement!")
    except urllib.error.HTTPError as e:
        assert e.code == 404, f"Expected 404 Not Found, got {e.code}"
        print(f"Rejected cross-org requirement query: HTTP {e.code} Not Found")

    # Org B listing requirements
    b_reqs = api_get("/procurement/requirements", token=token_b)
    assert len(b_reqs) == 0, f"Org B must see 0 requirements, saw {len(b_reqs)}"
    print(f"[PASS] Test 6: Cross-organisation isolation verified. Org B saw {len(b_reqs)} requirements.")

    # -------------------------------------------------------------
    # 7. Amal import with multiple material items
    # -------------------------------------------------------------
    print("\n--- TEST 7: Amal Webhook Ingestion with Multiple Material Items ---")
    amal_indent_id = f"IND-TEST-{uuid.uuid4().hex[:6].upper()}"
    amal_payload = {
        "external_indent_id": amal_indent_id,
        "project_code": proj_a["project_code"],
        "title": "Phase 2 Amal Masonry & Steel Batch",
        "site_address": proj_a["site_address"],
        "delivery_date": "2026-12-20",
        "items": [
            {
                "material_name": "Coromandel King Cement 53G",
                "category_hint": "Cement & Aggregates",
                "quantity": 300,
                "unit": "Bags",
                "spec": "ISI certified 53 grade"
            },
            {
                "material_name": "Tata Tiscon 550D Rebar 16mm",
                "category_hint": "Steel & Structural",
                "quantity": 6,
                "unit": "Tonnes",
                "spec": "Primary manufacturer test certificate"
            }
        ]
    }
    import hmac
    import hashlib
    import time
    amal_ts = int(time.time())
    amal_key = "amal_client_kbuild_01"
    amal_secret = "kbuild_sec_test_7f9a2b8e4d1c5036"
    raw_payload_bytes = json.dumps(amal_payload).encode("utf-8")
    amal_sig = hmac.new(amal_secret.encode("utf-8"), f"{amal_ts}.".encode("utf-8") + raw_payload_bytes, hashlib.sha256).hexdigest()
    amal_headers = {
        "X-Amal-Key-Id": amal_key,
        "X-Amal-Timestamp": str(amal_ts),
        "X-Amal-Signature": amal_sig
    }
    amal_res = api_post("/amal/webhook/indent", amal_payload, custom_headers=amal_headers)
    print(f"Amal Ingested: ID={amal_res['requirement_id']}, Code={amal_res['requirement_code']}")
    assert amal_res["status"] == "success"
    assert amal_res["requirement_code"].startswith("REQ-2026")

    # Verify detail in NanjilBuilds
    amal_detail = api_get(f"/procurement/requirements/{amal_res['requirement_id']}", token=token_a)
    assert amal_detail["source"] == "amal"
    assert amal_detail["external_id"] == amal_indent_id
    assert len(amal_detail["items"]) == 2
    print(f"[PASS] Test 7: Amal indent ingested into canonical requirement with code {amal_res['requirement_code']}.")

    # -------------------------------------------------------------
    # 8. Duplicate Amal event / idempotency test
    # -------------------------------------------------------------
    print("\n--- TEST 8: Amal Duplicate Event Idempotency Test ---")
    amal_dup_res = api_post("/amal/webhook/indent", amal_payload, custom_headers=amal_headers)
    print(f"Amal Duplicate Ingestion Response: {amal_dup_res}")
    assert amal_dup_res["status"] == "already_processed"
    assert amal_dup_res["requirement_id"] == amal_res["requirement_id"]
    assert amal_dup_res["requirement_code"] == amal_res["requirement_code"]
    assert "idempotent duplicate event" in amal_dup_res["message"]
    print("[PASS] Test 8: Duplicate Amal event safely handled with zero duplicate requirements created.")

    # -------------------------------------------------------------
    # 9. Requirement ID uniqueness and concurrency test
    # -------------------------------------------------------------
    print("\n--- TEST 9: Requirement ID Uniqueness & Concurrency Test ---")
    def create_concurrent_req(index):
        return api_post("/procurement/requirements", {
            "project_id": proj_a["id"],
            "title": f"Concurrent Requirement Thread {index}",
            "delivery_address": proj_a["site_address"],
            "delivery_date": "2026-12-25",
            "items": [
                {
                    "material_name": f"Material Thread {index}",
                    "subcategory_name": "General",
                    "quantity": 10 * (index + 1),
                    "unit": "Bags"
                }
            ]
        }, token=token_a)

    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(create_concurrent_req, i) for i in range(5)]
        concurrent_results = [f.result() for f in concurrent.futures.as_completed(futures)]

    req_codes = [r["requirement_code"] for r in concurrent_results]
    print(f"Concurrent Requirement Codes Generated: {req_codes}")
    assert len(req_codes) == 5
    assert len(set(req_codes)) == 5, f"Collision detected! Set count is {len(set(req_codes))} vs 5"
    print("[PASS] Test 9: Concurrency test passed with ZERO collisions across 5 simultaneous threads.")

    print("\n" + "=" * 70)
    print("ALL 9 PHASE 3 BACKEND TEST SUITES COMPLETED WITH 100% SUCCESS!")
    print("=" * 70)

if __name__ == "__main__":
    run_tests()
