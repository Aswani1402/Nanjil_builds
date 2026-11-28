import requests
import json
import sys

API_BASE = "http://127.0.0.1:8000/api/v1"

def test_full_lifecycle():
    print("=" * 70)
    print("🚀 STARTING FULL END-TO-END PROCUREMENT & VENDOR LIFECYCLE TEST")
    print("=" * 70)

    # -------------------------------------------------------------
    # 1. Builder Authentication
    # -------------------------------------------------------------
    print("\n[Step 1] Authenticating as Builder (buyer@kbuilders.in)...")
    res = requests.post(f"{API_BASE}/auth/login", data={"username": "buyer@kbuilders.in", "password": "Buyer@Kbuild2026"})
    if res.status_code != 200:
        print(f"❌ Builder login failed: {res.status_code} - {res.text}")
        sys.exit(1)
    builder_token = res.json()["access_token"]
    builder_headers = {"Authorization": f"Bearer {builder_token}"}
    print(f"✅ Builder Authenticated. Token length: {len(builder_token)}")

    # -------------------------------------------------------------
    # 2. Project Creation (Dedicated Project)
    # -------------------------------------------------------------
    print("\n[Step 2] Creating a New Dedicated Project ('Cape Coastal Villa - Phase 2')...")
    proj_payload = {
        "name": "Cape Coastal Villa - Phase 2",
        "site_address": "Beach Road, Muttom",
        "town": "Muttom",
        "pincode": "629252",
        "budget_paise": 500000000
    }
    res = requests.post(f"{API_BASE}/projects", headers=builder_headers, json=proj_payload)
    if res.status_code not in [200, 201]:
        print(f"❌ Project creation failed: {res.status_code} - {res.text}")
        sys.exit(1)
    proj_data = res.json()
    project_id = proj_data["id"]
    project_code = proj_data.get("project_code", "PRJ-CODE")
    print(f"✅ Project Created successfully!")
    print(f"   - Project ID: {project_id}")
    print(f"   - Project Code: {project_code}")
    print(f"   - Site: {proj_data['name']} at {proj_data['town']}")

    # -------------------------------------------------------------
    # 3. Project-Linked Requirement Creation (10 Bags of Cement)
    # -------------------------------------------------------------
    print("\n[Step 3] Creating Project-Linked Requirement with EXACT 10 Bags of Cement...")
    req_payload = {
        "project_id": project_id,
        "title": "Foundation Concrete 53G Cement Requisition",
        "delivery_address": "Beach Road, Muttom, Kanyakumari",
        "delivery_date": "2026-12-15",
        "items": [
            {
                "material_name": "OPC 53 Grade Cement",
                "subcategory_name": "Cement & Aggregates",
                "quantity": 10,
                "unit": "Bags",
                "spec_notes": "IS 12269 certified fresh factory batch"
            }
        ]
    }
    res = requests.post(f"{API_BASE}/procurement/requirements", headers=builder_headers, json=req_payload)
    if res.status_code not in [200, 201]:
        print(f"❌ Project requirement creation failed: {res.status_code} - {res.text}")
        sys.exit(1)
    req_data = res.json()
    req_id = req_data["requirement_id"]
    req_code = req_data["requirement_code"]
    print(f"✅ Project Requirement Created successfully!")
    print(f"   - Requirement ID: {req_id}")
    print(f"   - Requirement Unique Code: {req_code}")
    print(f"   - Linked Project: {project_code} ({project_id})")

    # Fetch requirement detail to get line item ID
    req_detail = requests.get(f"{API_BASE}/procurement/requirements/{req_id}", headers=builder_headers).json()
    rli_id = req_detail["items"][0]["id"]
    rli_qty = req_detail["items"][0]["quantity"]
    rli_unit = req_detail["items"][0]["unit"]
    print(f"   - Line Item: {req_detail['items'][0]['material_name']} | Qty: {rli_qty} {rli_unit} (ID: {rli_id})")
    assert rli_qty == 10, f"Expected 10 bags, got {rli_qty}"

    # -------------------------------------------------------------
    # 4. Direct Requirement WITHOUT Project (No Project)
    # -------------------------------------------------------------
    print("\n[Step 4] Creating Direct Quick Requirement WITHOUT dedicated project (project_id=None)...")
    direct_req_payload = {
        "project_id": None,
        "title": "Emergency Site Bricks Quick Order",
        "delivery_address": "Kottar, Nagercoil",
        "delivery_date": "2026-12-10",
        "items": [
            {
                "material_name": "Country Clay Red Bricks",
                "subcategory_name": "Bricks & Blocks",
                "quantity": 500,
                "unit": "Pcs",
                "spec_notes": "Table-moulded kiln-fired"
            }
        ]
    }
    res = requests.post(f"{API_BASE}/procurement/requirements", headers=builder_headers, json=direct_req_payload)
    if res.status_code not in [200, 201]:
        print(f"❌ Direct requirement creation failed: {res.status_code} - {res.text}")
        sys.exit(1)
    direct_data = res.json()
    print(f"✅ Direct Requirement Created successfully!")
    print(f"   - Direct Requirement ID: {direct_data['requirement_id']}")
    print(f"   - Direct Requirement Unique Code: {direct_data['requirement_code']}")

    # -------------------------------------------------------------
    # 5. Dispatch RFQ from the 10-Bag Requirement
    # -------------------------------------------------------------
    print("\n[Step 5] Dispatching RFQ from the 10-bag Cement Requirement...")
    rfq_payload = {
        "requirement_id": req_id,
        "line_item_ids": [rli_id],
        "title": "RFQ - 10 Bags OPC 53 Grade Cement (Muttom Site)",
        "submission_deadline": "2026-12-05",
        "delivery_address": "Beach Road, Muttom, Kanyakumari",
        "instructions": "Quotation must include unloading charges and GST breakdown"
    }
    res = requests.post(f"{API_BASE}/procurement/rfqs", headers=builder_headers, json=rfq_payload)
    if res.status_code not in [200, 201]:
        print(f"❌ RFQ creation failed: {res.status_code} - {res.text}")
        sys.exit(1)
    rfq_data = res.json()
    rfq_id = rfq_data["rfq_id"]
    rfq_number = rfq_data["rfq_number"]
    print(f"✅ RFQ Issued successfully!")
    print(f"   - RFQ ID: {rfq_id}")
    print(f"   - RFQ Number: {rfq_number}")

    # -------------------------------------------------------------
    # 6. Vendor Login & RFQ Visibility Verification
    # -------------------------------------------------------------
    print("\n[Step 6] Authenticating as Vendor (vendor@aonebricks.com)...")
    res = requests.post(f"{API_BASE}/auth/login", data={"username": "vendor@aonebricks.com", "password": "Vendor@A1Brick2026"})
    if res.status_code != 200:
        print(f"❌ Vendor login failed: {res.status_code} - {res.text}")
        sys.exit(1)
    vendor_token = res.json()["access_token"]
    vendor_headers = {"Authorization": f"Bearer {vendor_token}"}
    print(f"✅ Vendor Authenticated.")

    print("\n[Step 6b] Checking Vendor's Active RFQ Feed (GET /procurement/rfqs)...")
    res = requests.get(f"{API_BASE}/procurement/rfqs", headers=vendor_headers)
    if res.status_code != 200:
        print(f"❌ Vendor failed to list RFQs: {res.status_code} - {res.text}")
        sys.exit(1)
    vendor_rfqs = res.json()
    found_rfq = next((r for r in vendor_rfqs if r["id"] == rfq_id or r["rfq_number"] == rfq_number), None)
    if not found_rfq:
        print(f"❌ Newly created RFQ {rfq_number} NOT visible to vendor! Total visible: {len(vendor_rfqs)}")
        sys.exit(1)
    print(f"✅ Verified: RFQ {rfq_number} IS VISIBLE in Vendor's Feed! (Total RFQs: {len(vendor_rfqs)})")

    # Fetch detail as vendor
    res = requests.get(f"{API_BASE}/procurement/rfqs/{rfq_id}", headers=vendor_headers)
    assert res.status_code == 200, f"Vendor cannot view RFQ detail: {res.text}"
    vendor_rfq_detail = res.json()
    items_list = vendor_rfq_detail.get("items") or vendor_rfq_detail.get("line_items")
    v_item = items_list[0]
    print(f"   - Vendor sees line item: {v_item['material_name']} | Quantity: {v_item['quantity']} {v_item['unit']}")
    assert v_item["quantity"] == 10, f"Expected quantity 10, got {v_item['quantity']}"
    print(f"   - Real quantity verified: exactly 10 {v_item['unit']} (NOT mock 500 bags)!")

    # -------------------------------------------------------------
    # 7. Vendor Submits Commercial Quotation
    # -------------------------------------------------------------
    print("\n[Step 7] Vendor Submitting Commercial Quotation with deterministic integer paise math...")
    # 10 bags @ ₹385/bag = ₹3,850.00 = 385000 paise
    # 18% GST = (385000 * 1800) // 10000 = 69300 paise = ₹693.00
    # Delivery = ₹1,500.00 = 150000 paise
    # Total = 385000 + 69300 + 150000 = 604300 paise = ₹6,043.00
    quote_payload = {
        "rfq_id": rfq_id,
        "vendor_id": "vnd_0001",
        "valid_until": "2026-12-31",
        "payment_terms": "Immediate on delivery",
        "delivery_paise": 150000,
        "notes": "IS 12269 certified batch, delivered via mini-truck",
        "items": [
            {
                "requirement_line_item_id": v_item["requirement_line_item_id"],
                "material_name": v_item["material_name"],
                "quantity": 10,
                "unit": "Bags",
                "unit_price_paise": 38500,
                "tax_rate_bps": 1800,
                "tax_source": "vendor_declared",
                "tax_notes": "18.00% Standard GST"
            }
        ]
    }
    res = requests.post(f"{API_BASE}/procurement/quotes", headers=vendor_headers, json=quote_payload)
    if res.status_code not in [200, 201]:
        print(f"❌ Vendor quote submission failed: {res.status_code} - {res.text}")
        sys.exit(1)
    quote_res = res.json()
    quote_id = quote_res.get("quote_id") or quote_res.get("id")
    quote_number = quote_res.get("quote_number")
    print(f"✅ Quotation Submitted Successfully!")
    print(f"   - Quote ID: {quote_id}")
    print(f"   - Quote Number: {quote_number}")
    print(f"   - Total Landed Price: {quote_res.get('total_inr')} ({quote_res.get('total_paise')} paise)")
    assert quote_res["total_paise"] == 604300, f"Expected 604300 paise, got {quote_res['total_paise']}"

    # -------------------------------------------------------------
    # 8. Vendor Store Profile Management
    # -------------------------------------------------------------
    print("\n[Step 8] Testing Vendor Store Profile Management (PUT /vendors/{vendor_id})...")
    update_store_payload = {
        "name": "A One Bricks & Premium Builders Supplies",
        "contact_person": "M. Murugan (Managing Partner)",
        "phone": "9842100001",
        "address": "National Highway 47, Parvathipuram, Nagercoil",
        "town": "Nagercoil",
        "pincode": "629003",
        "products_summary": "Country Red Bricks, Wirecut Bricks, Solid Blocks, Fly Ash Bricks, Cement 53 Grade, River Sand, M-Sand, Blue Metal",
        "whatsapp_opt_in": True
    }
    res = requests.put(f"{API_BASE}/vendors/vnd_0001", headers=vendor_headers, json=update_store_payload)
    if res.status_code != 200:
        print(f"❌ Store profile update failed: {res.status_code} - {res.text}")
        sys.exit(1)
    store_res = res.json()
    print(f"✅ Store Profile Updated successfully!")
    print(f"   - Store Name: {store_res['vendor']['name']}")
    print(f"   - Contact: {store_res['vendor']['contact_person']}")
    print(f"   - Products: {store_res['vendor']['products_summary']}")
    print(f"   - WhatsApp Opt-in: {store_res['vendor']['whatsapp_opt_in']}")

    # -------------------------------------------------------------
    # 9. Builder Reviews Quote Matrix & Awards Purchase Order
    # -------------------------------------------------------------
    print("\n[Step 9] Builder Reviews Comparison Matrix & Awards Quote to create PO...")
    res = requests.get(f"{API_BASE}/procurement/quotes/compare/{rfq_id}", headers=builder_headers)
    if res.status_code != 200:
        print(f"❌ Builder failed to get RFQ quotes: {res.status_code} - {res.text}")
        sys.exit(1)
    compare_data = res.json()
    quotes_matrix = compare_data.get("comparison_matrix", [])
    print(f"   - Quotes received for {rfq_number}: {len(quotes_matrix)}")
    assert len(quotes_matrix) >= 1, "Expected at least 1 quote"

    # Award the quote
    res = requests.post(f"{API_BASE}/procurement/quotes/{quote_id}/award", headers=builder_headers, json={"notes": "Competitive pricing and verified batch quality"})
    if res.status_code not in [200, 201]:
        print(f"❌ Awarding quote failed: {res.status_code} - {res.text}")
        sys.exit(1)
    award_res = res.json()
    po_id = award_res["po_id"]
    po_number = award_res["po_number"]
    print(f"✅ Purchase Order Issued successfully!")
    print(f"   - PO ID: {po_id}")
    print(f"   - PO Number: {po_number}")
    print(f"   - PO Total Landed Value: ₹{award_res['total_paise']/100:.2f}")

    # Verify PO Lineage
    po_detail = requests.get(f"{API_BASE}/procurement/purchase-orders/{po_id}", headers=builder_headers).json()
    print(f"\n[Step 9b] Full Procurement Lineage Trace:")
    print(f"   ├── Project: {project_code} ({project_id})")
    print(f"   ├── Requirement: {req_code} ({req_id})")
    print(f"   ├── RFQ: {rfq_number} ({rfq_id})")
    print(f"   ├── Quotation: {quote_number} ({quote_id})")
    print(f"   └── Purchase Order: {po_number} ({po_id})")
    print(f"       Status: {po_detail['status']} • Landed: ₹{po_detail['total_paise']/100:.2f}")

    # -------------------------------------------------------------
    # 10. Platform Admin Console Verification
    # -------------------------------------------------------------
    print("\n[Step 10] Platform Admin Login & Console Verification (admin / admin)...")
    res = requests.post(f"{API_BASE}/auth/login", data={"username": "admin", "password": "admin"})
    if res.status_code != 200:
        print(f"❌ Admin login failed: {res.status_code} - {res.text}")
        sys.exit(1)
    admin_token = res.json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # Verify builders summary in Admin
    b_res = requests.get(f"{API_BASE}/admin/builders", headers=admin_headers)
    assert b_res.status_code == 200, "Admin cannot list builders"
    builders = b_res.json() if isinstance(b_res.json(), list) else b_res.json().get("builders", [])
    print(f"   - Admin sees {len(builders)} registered builder organizations.")

    # Verify vendor toggle in Admin
    v_toggle = requests.post(f"{API_BASE}/admin/vendors/vnd_0001/toggle-verify", headers=admin_headers)
    assert v_toggle.status_code == 200, "Admin toggle verify failed"
    print(f"   - Admin toggled vnd_0001 verification: is_verified = {v_toggle.json()['is_verified']}")
    # Toggle back to true
    if not v_toggle.json()["is_verified"]:
        requests.post(f"{API_BASE}/admin/vendors/vnd_0001/toggle-verify", headers=admin_headers)

    print("\n" + "=" * 70)
    print("🎉 ALL 10 END-TO-END WORKFLOW TESTS PASSED 100% SUCCESFULLY!")
    print("=" * 70)

if __name__ == "__main__":
    test_full_lifecycle()
