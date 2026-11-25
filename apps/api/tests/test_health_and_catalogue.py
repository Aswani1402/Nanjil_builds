import os
import sys

# Ensure project root is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

import pytest
from fastapi.testclient import TestClient
from apps.api.src.main import app

client = TestClient(app)

def test_health_check():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["database"]["materials_count"] == 6319
    assert data["database"]["vendors_count"] == 272

def test_catalogue_categories_and_counts():
    response = client.get("/api/v1/catalogue/categories")
    assert response.status_code == 200
    cats = response.json()
    assert len(cats) == 10
    cat_names = [c["name"] for c in cats]
    assert "Exterior" in cat_names
    assert "Interior" in cat_names
    assert "MEP & Building Services" in cat_names

def test_catalogue_materials_search():
    # Test search for cement or steel
    response = client.get("/api/v1/catalogue/materials?q=cement&limit=10")
    assert response.status_code == 200
    data = response.json()
    assert data["total"] > 0
    assert len(data["items"]) <= 10
    for item in data["items"]:
        assert "cement" in item["name"].lower() or (item["spec"] and "cement" in item["spec"].lower())

def test_vendors_directory_and_privacy_gating():
    response = client.get("/api/v1/vendors?limit=10")
    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 272
    assert len(data["items"]) == 10
    # For unverified legacy vendors, phone must be masked
    first_vendor = data["items"][0]
    if not first_vendor["is_verified"]:
        assert "******" in first_vendor["phone"]

def test_vendor_town_filter():
    response = client.get("/api/v1/vendors?town=Nagercoil")
    assert response.status_code == 200
    data = response.json()
    assert data["total"] > 0
    for v in data["items"]:
        assert "nagercoil" in v["town"].lower()
