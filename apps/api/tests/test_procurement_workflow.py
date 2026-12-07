import os
import sys

# Ensure project root is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

import pytest
from fastapi.testclient import TestClient
from apps.api.src.main import app

client = TestClient(app)

def test_full_procurement_workflow_end_to_end():
    # 1. Login as Buyer
    login_resp = client.post("/api/v1/auth/login", data={"username": "buyer@kbuilders.in", "password": "Buyer@Kbuild2026"})
    assert login_resp.status_code == 200
    buyer_token = login_resp.json()["access_token"]
    buyer_headers = {"Authorization": f"Bearer {buyer_token}"}

    # 2. Get active Project
    proj_resp = client.get("/api/v1/projects", headers=buyer_headers)
    assert proj_resp.status_code == 200
    projects = proj_resp.json()
    assert len(projects) > 0
    project_id = projects[0]["id"]

    # 3. Create Material Requirement
    req_payload = {
        "project_id": project_id,
        "title": "Foundation Cement & TMT Steel Requirement",
        "delivery_address": "Site 4, Asaripallam Road, Vadasery, Nagercoil",
        "delivery_date": "2026-12-15",
        "items": [
            {
                "material_name": "OPC 53 Grade Cement",
                "subcategory_name": "Cement, lime and binders",
                "quantity": 500,
                "unit": "Bags",
                "target_price_paise": 38000 # ₹380 per bag
            },
            {
                "material_name": "12mm Fe550 TMT Rebar",
                "subcategory_name": "Reinforcing steel and rebar",
                "quantity": 5,
                "unit": "Tonnes",
                "target_price_paise": 6200000 # ₹62,000 per tonne
            }
        ]
    }
    create_req_resp = client.post("/api/v1/procurement/requirements", json=req_payload, headers=buyer_headers)
    assert create_req_resp.status_code == 200
    requirement_id = create_req_resp.json()["requirement_id"]

    # 4. Create RFQ with Supplier Auto-Matching
    # Use a far-future deadline so this date-independent regression test does
    # not become time-bombed as the calendar advances past the quote window.
    rfq_payload = {
        "requirement_id": requirement_id,
        "submission_deadline": "2035-12-05"
    }
    rfq_resp = client.post("/api/v1/procurement/rfqs", json=rfq_payload, headers=buyer_headers)
    assert rfq_resp.status_code == 200
    rfq_data = rfq_resp.json()
    rfq_id = rfq_data["rfq_id"]
    assert rfq_data["rfq_number"].startswith("RFQ-NGL-")

    # Issue signed vendor invite links for two vendors
    from urllib.parse import parse_qs, urlparse
    invite_resp = client.post(
        f"/api/v1/procurement/rfqs/{rfq_id}/invite-links",
        json={"vendor_ids": ["vnd_0001", "vnd_0002"], "auto_match": False},
        headers=buyer_headers,
    )
    assert invite_resp.status_code == 200
    invites_by_vendor = {inv["vendor_id"]: inv for inv in invite_resp.json()["invited_vendors"]}
    token_a = parse_qs(urlparse(invites_by_vendor["vnd_0001"]["signed_path"]).query)["t"][0]
    token_b = parse_qs(urlparse(invites_by_vendor["vnd_0002"]["signed_path"]).query)["t"][0]

    # 5. Vendor A Submits Structured Quotation using signed invite token (Integer paise calculation)
    # 500 bags @ ₹390 = ₹195,000 (19500000 paise). 18% GST = 3510000 paise. Total line 1 = 23010000 paise.
    # 5 tonnes @ ₹61,000 = ₹305,000 (30500000 paise). 18% GST = 5490000 paise. Total line 2 = 35990000 paise.
    # Delivery = ₹3,000 (300000 paise). Landed Total = 62300000 paise (₹6,23,000.00).
    quote_payload_a = {
        "rfq_id": rfq_id,
        "invite_token": token_a,
        "valid_until": "2035-12-10",
        "payment_terms": "30 days net",
        "delivery_paise": 300000,
        "notes": "Direct factory supply with Mill Test Certificates",
        "items": [
            {
                "material_name": "OPC 53 Grade Cement",
                "quantity": 500,
                "unit": "Bags",
                "unit_price_paise": 39000,
                "tax_rate_bps": 1800
            },
            {
                "material_name": "12mm Fe550 TMT Rebar",
                "quantity": 5,
                "unit": "Tonnes",
                "unit_price_paise": 6100000,
                "tax_rate_bps": 1800
            }
        ]
    }
    quote_a_resp = client.post("/api/v1/procurement/quotes", json=quote_payload_a)
    assert quote_a_resp.status_code == 200
    quote_a_id = quote_a_resp.json()["quote_id"]
    assert quote_a_resp.json()["total_paise"] == 59300000

    # 6. Vendor B Submits Competitor Quotation using signed invite token
    # 500 bags @ ₹400 = ₹200,000 (20000000 paise). 18% GST = 3600000 paise.
    # 5 tonnes @ ₹62,000 = ₹310,000 (31000000 paise). 18% GST = 5580000 paise.
    # Delivery = ₹2,500 (250000 paise). Landed Total = 60430000 paise.
    quote_payload_b = {
        "rfq_id": rfq_id,
        "invite_token": token_b,
        "valid_until": "2035-12-10",
        "payment_terms": "15 days net",
        "delivery_paise": 250000,
        "notes": "Immediate dispatch available",
        "items": [
            {
                "material_name": "OPC 53 Grade Cement",
                "quantity": 500,
                "unit": "Bags",
                "unit_price_paise": 40000,
                "tax_rate_bps": 1800
            },
            {
                "material_name": "12mm Fe550 TMT Rebar",
                "quantity": 5,
                "unit": "Tonnes",
                "unit_price_paise": 6200000,
                "tax_rate_bps": 1800
            }
        ]
    }
    quote_b_resp = client.post("/api/v1/procurement/quotes", json=quote_payload_b)
    assert quote_b_resp.status_code == 200
    assert quote_b_resp.json()["total_paise"] == 60430000

    # 7. Generate Side-by-Side Comparison Matrix
    compare_resp = client.get(f"/api/v1/procurement/quotes/compare/{rfq_id}", headers=buyer_headers)
    assert compare_resp.status_code == 200
    matrix = compare_resp.json()
    assert matrix["quotes_count"] == 2
    # Verify deterministic ordering: lowest total first
    assert matrix["comparison_matrix"][0]["quote_id"] == quote_a_id
    assert matrix["recommendation"]["recommended_quote_id"] == quote_a_id

    # 8. Test Role-Based Security: Buyer cannot approve/award quote (only Approver can)
    fail_award_resp = client.post(f"/api/v1/procurement/quotes/{quote_a_id}/award", json={"notes": "Awarding best quote"}, headers=buyer_headers)
    assert fail_award_resp.status_code == 403

    # 9. Login as Approver and Award Quote -> Issues Binding Purchase Order
    approver_login = client.post("/api/v1/auth/login", data={"username": "approver@kbuilders.in", "password": "Approve@Kbuild2026"})
    assert approver_login.status_code == 200
    approver_token = approver_login.json()["access_token"]
    approver_headers = {"Authorization": f"Bearer {approver_token}"}

    award_resp = client.post(f"/api/v1/procurement/quotes/{quote_a_id}/award", json={"notes": "Approved for foundation stage"}, headers=approver_headers)
    assert award_resp.status_code == 200
    po_data = award_resp.json()
    po_id = po_data["po_id"]
    assert po_data["po_number"].startswith("PO-NGL-")
    assert po_data["total_paise"] == 59300000
    # ₹5,93,000.00 is above the ₹5,00,000 second threshold: two distinct approvers required.
    assert po_data["required_approvals"] == 2
    assert po_data["requires_second_approval"] is True
    assert po_data["po_status"] == "pending_approval"

    # The same approver cannot satisfy both approval slots.
    duplicate_approval = client.post(
        f"/api/v1/procurement/purchase-orders/{po_id}/approvals",
        json={"reason": "duplicate"},
        headers=approver_headers,
    )
    assert duplicate_approval.status_code == 400

    # Provision a second distinct builder approver for this isolated test database.
    from packages.db.session import SessionLocal
    from packages.db.models import User
    from apps.api.src.core.security import hash_password

    db = SessionLocal()
    try:
        if not db.query(User).filter(User.email == "approver2@kbuilders.in").first():
            db.add(
                User(
                    id="usr_appr_002_t1",
                    org_id="org_bld_001",
                    email="approver2@kbuilders.in",
                    hashed_password=hash_password("Approve2@Kbuild2026"),
                    full_name="Second Approver",
                    role="approver",
                    is_active=True,
                    is_verified=True,
                )
            )
            db.commit()
    finally:
        db.close()

    approver2_login = client.post(
        "/api/v1/auth/login",
        data={"username": "approver2@kbuilders.in", "password": "Approve2@Kbuild2026"},
    )
    assert approver2_login.status_code == 200
    approver2_headers = {"Authorization": f"Bearer {approver2_login.json()['access_token']}"}

    second_approval = client.post(
        f"/api/v1/procurement/purchase-orders/{po_id}/approvals",
        json={"reason": "Second approval"},
        headers=approver2_headers,
    )
    assert second_approval.status_code == 200
    assert second_approval.json()["issued"] is True
    assert second_approval.json()["po_status"] == "issued"

    # PO PDF is now served by the FastAPI backend.
    pdf_resp = client.get(f"/api/v1/procurement/purchase-orders/{po_id}/pdf", headers=approver_headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"].startswith("application/pdf")
    assert pdf_resp.content[:4] == b"%PDF"

    # Controlled revision: reason required, approver-only, prior revision preserved.
    rev_resp = client.post(
        f"/api/v1/procurement/purchase-orders/{po_id}/revisions",
        json={"reason": "Delivery address corrected", "delivery_address": "Updated Site, Nagercoil"},
        headers=approver_headers,
    )
    assert rev_resp.status_code == 200
    assert rev_resp.json()["revision"] == 2
    revisions = client.get(f"/api/v1/procurement/purchase-orders/{po_id}/revisions", headers=approver_headers)
    assert revisions.status_code == 200
    assert len(revisions.json()["revisions"]) == 2

    # Buyer cannot approve or revise.
    assert client.post(
        f"/api/v1/procurement/purchase-orders/{po_id}/revisions",
        json={"reason": "buyer attempt"},
        headers=buyer_headers,
    ).status_code == 403

    # 10. Update PO Status to acknowledged and delivered
    status_resp = client.patch(f"/api/v1/procurement/purchase-orders/{po_id}/status", json={"status": "acknowledged"}, headers=approver_headers)
    assert status_resp.status_code == 200
    assert status_resp.json()["new_status"] == "acknowledged"
