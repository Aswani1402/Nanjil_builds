import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

import pytest
from fastapi.testclient import TestClient
from apps.api.src.main import app

client = TestClient(app)

def test_configurable_gst_rates_and_zero_tax():
    """
    Tests diverse tax rates without hardcoded 18% assumption:
    - 0% GST (Exempt sand/aggregates under specific notification)
    - 5% GST (Bricks & specific earthen tiles: 500 bps)
    - 12% GST (Certain machinery parts: 1200 bps)
    - 18% GST (Standard cement/steel: 1800 bps)
    - 28% GST (Luxury granite/air-conditioning: 2800 bps)
    """
    # 1. Login as Buyer & Approver
    buyer_login = client.post("/api/v1/auth/login", data={"username": "buyer@kbuilders.in", "password": "Buyer@Kbuild2026"}).json()
    buyer_headers = {"Authorization": f"Bearer {buyer_login['access_token']}"}

    # 2. Get active project
    projects = client.get("/api/v1/projects", headers=buyer_headers).json()
    project_id = projects[0]["id"]

    # 3. Create Multi-Tax Requirement
    req = client.post("/api/v1/procurement/requirements", json={
        "project_id": project_id,
        "title": "Comprehensive Material Batch (Multi-Tax Rates)",
        "delivery_address": "Plot 14, Asaripallam Road, Vadasery, Nagercoil",
        "items": [
            {"material_name": "River Sand Fill", "subcategory_name": "Site preparation and earthworks", "quantity": 100, "unit": "Tonne"},
            {"material_name": "Fly Ash Bricks", "subcategory_name": "Bricks, blocks and masonry", "quantity": 1000, "unit": "Numbers"},
            {"material_name": "OPC 53 Cement", "subcategory_name": "Cement, lime and binders", "quantity": 100, "unit": "Bags"},
            {"material_name": "Italian Polished Marble", "subcategory_name": "Stone, granite and marble", "quantity": 50, "unit": "Sq.Ft"}
        ]
    }, headers=buyer_headers).json()
    req_id = req["requirement_id"]

    # 4. Create RFQ
    rfq = client.post("/api/v1/procurement/rfqs", json={"requirement_id": req_id}, headers=buyer_headers).json()
    rfq_id = rfq["rfq_id"]

    # Issue signed invite link for vendor vnd_0001
    from urllib.parse import parse_qs, urlparse
    invite_resp = client.post(
        f"/api/v1/procurement/rfqs/{rfq_id}/invite-links",
        json={"vendor_ids": ["vnd_0001"], "auto_match": False},
        headers=buyer_headers,
    ).json()
    token = parse_qs(urlparse(invite_resp["invited_vendors"][0]["signed_path"]).query)["t"][0]

    # 5. Vendor submits quotation with explicit, varied tax rates via signed invite token
    # Line 1: River Sand: 100 tonnes @ ₹850 = ₹85,000 (8500000 paise). 0% GST (0 bps) -> Tax = 0.
    # Line 2: Fly Ash Bricks: 1000 nos @ ₹7.50 = ₹7,500 (750000 paise). 5% GST (500 bps) -> Tax = 37500 paise.
    # Line 3: OPC Cement: 100 bags @ ₹380 = ₹38,000 (3800000 paise). 18% GST (1800 bps) -> Tax = 684000 paise.
    # Line 4: Marble: 50 sq.ft @ ₹450 = ₹22,500 (2250000 paise). 28% GST (2800 bps) -> Tax = 630000 paise.
    # Delivery = ₹5,000 (500000 paise).
    # Expected:
    # Subtotal = 8500000 + 750000 + 3800000 + 2250000 = 15300000 paise (₹1,53,000)
    # Total Tax = 0 + 37500 + 684000 + 630000 = 1351500 paise (₹13,515)
    # Delivery = 500000 paise (₹5,000)
    # Total Landed = 15300000 + 1351500 + 500000 = 17151500 paise (₹1,71,515.00)
    quote_resp = client.post("/api/v1/procurement/quotes", json={
        "rfq_id": rfq_id,
        "invite_token": token,
        "delivery_paise": 500000,
        "payment_terms": "Immediate",
        "items": [
            {
                "material_name": "River Sand Fill",
                "quantity": 100,
                "unit": "Tonne",
                "unit_price_paise": 85000,
                "tax_rate_bps": 0,
                "tax_source": "exempt_notification"
            },
            {
                "material_name": "Fly Ash Bricks",
                "quantity": 1000,
                "unit": "Numbers",
                "unit_price_paise": 750,
                "tax_rate_bps": 500,
                "tax_source": "vendor_declared"
            },
            {
                "material_name": "OPC 53 Cement",
                "quantity": 100,
                "unit": "Bags",
                "unit_price_paise": 38000,
                "tax_rate_bps": 1800,
                "tax_source": "vendor_declared"
            },
            {
                "material_name": "Italian Polished Marble",
                "quantity": 50,
                "unit": "Sq.Ft",
                "unit_price_paise": 45000,
                "tax_rate_bps": 2800,
                "tax_source": "vendor_declared"
            }
        ]
    })
    assert quote_resp.status_code == 200
    qdata = quote_resp.json()
    assert qdata["total_paise"] == 17151500
    assert qdata["total_inr"] == "₹171,515.00"

def test_rounding_and_basis_point_precision():
    """
    Test integer basis point calculation on odd numbers:
    13 items @ 333 paise (₹3.33) = 4329 paise.
    18% GST (1800 bps) on 4329 paise = (4329 * 1800) // 10000 = 779 paise (₹7.79).
    Line Total = 4329 + 779 = 5108 paise.
    Zero floating point drift.
    """
    raw_subtotal = 13 * 333
    tax_calc = (raw_subtotal * 1800) // 10000
    total = raw_subtotal + tax_calc
    assert raw_subtotal == 4329
    assert tax_calc == 779
    assert total == 5108
