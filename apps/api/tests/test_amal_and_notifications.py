import os
import sys

# Ensure project root is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

import pytest
from fastapi.testclient import TestClient
from apps.api.src.main import app

client = TestClient(app)

import uuid

def test_amal_indent_intake_and_idempotency():
    test_id = f"AMAL-IND-{uuid.uuid4().hex[:8]}"
    payload = {
        "external_indent_id": test_id,
        "project_code": "PRJ-NGL-001",
        "title": "Amal ERP Intake: Phase 1 Masonry Blocks",
        "site_address": "Plot 14, Asaripallam Road, Vadasery, Nagercoil",
        "delivery_date": "2026-12-20",
        "items": [
            {
                "material_name": "Solid Concrete Blocks 8x8x16",
                "category_hint": "Bricks, blocks and masonry",
                "quantity": 2500,
                "unit": "Numbers",
                "spec": "High compressive strength 5.0 N/mm2"
            }
        ]
    }

    # First ingestion
    resp1 = client.post("/api/v1/amal/webhook/indent", json=payload)
    assert resp1.status_code == 200
    data1 = resp1.json()
    assert data1["status"] == "success"
    req_id = data1["requirement_id"]

    # Second duplicate ingestion (idempotency check)
    resp2 = client.post("/api/v1/amal/webhook/indent", json=payload)
    assert resp2.status_code == 200
    data2 = resp2.json()
    assert data2["status"] == "already_processed"
    assert data2["requirement_id"] == req_id

    # Poll status from Amal perspective
    status_resp = client.get(f"/api/v1/amal/status/{test_id}")
    assert status_resp.status_code == 200
    assert status_resp.json()["sync_status"] == "processed"

def test_whatsapp_opt_out_compliance():
    # Send opt-out webhook for phone 9629628252
    webhook_payload = {
        "event_type": "opt_out",
        "from_phone": "9629628252",
        "text": "STOP"
    }
    resp = client.post("/api/v1/notifications/whatsapp/webhook", json=webhook_payload)
    assert resp.status_code == 200
    assert resp.json()["status"] == "success"
