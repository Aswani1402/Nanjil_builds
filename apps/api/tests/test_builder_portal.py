import os
import sys

# Ensure project root is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

import pytest
from fastapi.testclient import TestClient
from apps.api.src.main import app

client = TestClient(app)

def test_builder_metrics_unauthenticated():
    res = client.get("/api/v1/procurement/builder/metrics", headers={"Authorization": "Bearer invalid_token"})
    assert res.status_code == 401

def test_builder_metrics_authenticated():
    login_res = client.post(
        "/api/v1/auth/login",
        data={"username": "buyer@kbuilders.in", "password": "Buyer@Kbuild2026"}
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    res = client.get("/api/v1/procurement/builder/metrics", headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert "metrics" in data
    metrics = data["metrics"]
    assert "active_projects" in metrics
    assert "purchase_requests" in metrics
    assert "rfqs_awaiting" in metrics
    assert "quotes_received" in metrics
    assert "comparison_pending" in metrics
    assert "approvals_pending" in metrics
    assert "pos_issued" in metrics
    assert "deliveries_pending" in metrics

def test_create_and_update_project_with_autocode():
    login_res = client.post(
        "/api/v1/auth/login",
        data={"username": "buyer@kbuilders.in", "password": "Buyer@Kbuild2026"}
    )
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Create project without specifying project_code -> auto-generated NB-YYYY-XXXX
    payload = {
        "name": "Phase 2 Automated Test Project",
        "site_address": "42 Beach Road",
        "town": "Nagercoil",
        "pincode": "629002",
        "budget_inr": 2500000.0,
    }
    create_res = client.post("/api/v1/projects", json=payload, headers=headers)
    assert create_res.status_code == 200
    proj_data = create_res.json()
    assert proj_data["name"] == payload["name"]
    assert proj_data["project_code"].startswith("NB-")
    proj_id = proj_data["id"]

    # Verify project details endpoint
    details_res = client.get(f"/api/v1/projects/{proj_id}", headers=headers)
    assert details_res.status_code == 200
    details = details_res.json()
    assert details["project_code"] == proj_data["project_code"]
    assert "requirements" in details
    assert "rfqs" in details
    assert "purchase_orders" in details

    # Update project
    patch_res = client.patch(
        f"/api/v1/projects/{proj_id}",
        json={"budget_inr": 3000000.0, "status": "active"},
        headers=headers
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["budget_inr"] == "₹3,000,000.00"
