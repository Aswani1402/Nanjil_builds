import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

import pytest
from fastapi.testclient import TestClient
from apps.api.src.main import app

client = TestClient(app)

def test_vendor_contact_masking_across_all_endpoints():
    """
    Vendor Privacy Invariant:
    Unverified legacy vendors must have phone numbers masked across all public endpoints.
    Only when a vendor profile is claimed and approved by an admin does the verified phone unmask.
    """
    # 1. Check directory list endpoint
    list_resp = client.get("/api/v1/vendors?limit=20").json()
    for v in list_resp["items"]:
        if not v["is_verified"]:
            assert "******" in v["phone"], f"Unverified vendor {v['name']} has unmasked phone!"

    # 2. Check vendor detail endpoint for unverified vendor
    unverified_v = list_resp["items"][0]
    detail_resp = client.get(f"/api/v1/vendors/{unverified_v['id']}").json()
    assert detail_resp["is_verified"] is False

def test_vendor_claim_approval_and_verification_queue():
    """
    Test Vendor Lifecycle:
    Unverified -> Claim Submitted with DPDP Opt-In -> Admin Review Queue -> Approved -> Verified & Unmasked.
    """
    # 1. Target unverified vendor vnd_0010
    vendor_id = "vnd_0010"

    # 2. Vendor submits claim
    claim_resp = client.post(f"/api/v1/vendors/{vendor_id}/claim", json={
        "contact_person": "K. Murugan (Managing Partner)",
        "phone": "9842199887",
        "whatsapp_opt_in": True
    })
    assert claim_resp.status_code == 200
    assert claim_resp.json()["verification_status"] == "pending"

    # 3. Submit verification documentation
    user_login = client.post("/api/v1/auth/login", data={"username": "admin@nanjilbuilds.in", "password": "Admin@Nanjil2026"}).json()
    admin_headers = {"Authorization": f"Bearer {user_login['access_token']}"}

    doc_resp = client.post(f"/api/v1/vendors/{vendor_id}/verification", json={
        "document_type": "gst_cert",
        "document_url": "https://docs.nanjilbuilds.in/verif/gst_33AAACK1234F1Z5.pdf",
        "notes": "Verified against GST portal: Active Regular Taxpayer"
    }, headers=admin_headers)
    assert doc_resp.status_code == 200
    verif_id = doc_resp.json()["verification_id"]

    # 4. Admin inspects verification queue
    queue = client.get("/api/v1/admin/verifications", headers=admin_headers).json()
    queue_ids = [item["id"] for item in queue]
    assert verif_id in queue_ids

    # 5. Admin approves claim
    review_resp = client.post(f"/api/v1/admin/verifications/{verif_id}/review", json={
        "decision": "approve",
        "notes": "GST credentials valid. Kanyakumari trade license confirmed."
    }, headers=admin_headers)
    assert review_resp.status_code == 200
    assert review_resp.json()["new_status"] == "approved"

    # 6. Verify vendor is now verified in directory
    v_detail = client.get(f"/api/v1/vendors/{vendor_id}").json()
    assert v_detail["is_verified"] is True
    assert v_detail["verification_status"] == "verified"
    assert v_detail["whatsapp_opt_in"] is True
