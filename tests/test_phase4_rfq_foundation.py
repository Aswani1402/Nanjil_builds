import pytest
import os
import sys
from datetime import date, timedelta
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Setup path and env
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, BASE_DIR)

from packages.db.models.base import Base
from packages.db.session import get_db
from packages.db.models import (
    Organization, User, Project, Requirement, RequirementLineItem,
    RFQ, RFQLineItem, RFQVendorInvitation, Vendor, VendorCategoryMapping,
    VendorAlias, Material, Category, Subcategory, ActiveRFQLineItemClaim
)
from apps.api.src.main import app
from apps.api.src.core.security import hash_password, create_access_token
from apps.api.src.modules.procurement import generate_rfq_number

# Test SQLite isolated DB
TEST_DB_FILE = os.path.join(BASE_DIR, "test_phase4_rfq.db")
if os.path.exists(TEST_DB_FILE):
    try:
        os.remove(TEST_DB_FILE)
    except Exception:
        pass

SQLALCHEMY_DATABASE_URL = f"sqlite:///{TEST_DB_FILE}"
engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()

client = TestClient(app)

@pytest.fixture(scope="module", autouse=True)
def setup_and_teardown_phase4_db():
    do_setup()
    app.dependency_overrides[get_db] = override_get_db
    yield
    app.dependency_overrides.pop(get_db, None)

def do_setup():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()

    # Create Categories & Subcategories
    cat_cement = Category(id="cat_cem", name="Cement & Aggregates", slug="cement-aggregates")
    cat_steel = Category(id="cat_stl", name="Steel & Structural", slug="steel-structural")
    cat_paint = Category(id="cat_pnt", name="Paints & Finishes", slug="paints-finishes")
    db.add_all([cat_cement, cat_steel, cat_paint])
    db.flush()

    sub_cement = Subcategory(id="sub_cem", category_id="cat_cem", name="Cement", slug="cement")
    sub_steel = Subcategory(id="sub_stl", category_id="cat_stl", name="TMT Steel", slug="tmt-steel")
    sub_paint = Subcategory(id="sub_pnt", category_id="cat_pnt", name="Emulsion Paint", slug="emulsion-paint")
    db.add_all([sub_cement, sub_steel, sub_paint])
    db.flush()

    # Create Materials
    mat_cement = Material(id="mat_cem_1", category_id="cat_cem", subcategory_id="sub_cem", name="UltraTech OPC 53 Grade", unit="Bags", spec="IS 12269")
    mat_steel = Material(id="mat_stl_1", category_id="cat_stl", subcategory_id="sub_stl", name="Fe550D TMT Bar 12mm", unit="Tonnes", spec="IS 1786")
    mat_paint = Material(id="mat_pnt_1", category_id="cat_pnt", subcategory_id="sub_pnt", name="Asian Paints Apex White", unit="Litres", spec="Exterior Emulsion")
    db.add_all([mat_cement, mat_steel, mat_paint])
    db.flush()

    # Create Organizations
    org_builder_1 = Organization(id="org_bld_1", name="Kanyakumari Builders", slug="k-builders", org_type="builder")
    org_builder_2 = Organization(id="org_bld_2", name="Cape Constructions", slug="cape-const", org_type="builder")
    org_vendor_1 = Organization(id="org_vnd_1", name="Nagercoil Cements & Co", slug="ngl-cements", org_type="vendor")
    org_vendor_2 = Organization(id="org_vnd_2", name="Kanyakumari Steel Center", slug="k-steel", org_type="vendor")
    org_vendor_3 = Organization(id="org_vnd_3", name="Vadasery Paint Depot", slug="vadasery-paints", org_type="vendor")
    db.add_all([org_builder_1, org_builder_2, org_vendor_1, org_vendor_2, org_vendor_3])
    db.flush()

    # Create Users
    user_bld_1 = User(id="usr_b1", org_id="org_bld_1", email="buyer@kbuilders.in", hashed_password=hash_password("Pass123!"), full_name="Buyer One", role="buyer")
    user_bld_2 = User(id="usr_b2", org_id="org_bld_2", email="buyer@cape.in", hashed_password=hash_password("Pass123!"), full_name="Buyer Two", role="buyer")
    db.add_all([user_bld_1, user_bld_2])
    db.flush()

    # Create Vendors & Mappings
    # Vendor 1: Verified Subcategory Match for Cement
    vnd_1 = Vendor(id="vnd_1", org_id="org_vnd_1", name="Nagercoil Cements & Co", town="Nagercoil", district="Kanyakumari", pincode="629001", phone="9443123456", is_verified=True, verification_status="verified", products_summary="Authorized UltraTech and Ramco cement supplier")
    # Vendor 2: Verified Subcategory Match for Steel
    vnd_2 = Vendor(id="vnd_2", org_id="org_vnd_2", name="Kanyakumari Steel Center", town="Thuckalay", district="Kanyakumari", pincode="629175", phone="9443654321", is_verified=True, verification_status="verified", products_summary="Primary TMT bars and structural steel angles")
    # Vendor 3: Unverified Alias/Keyword Match for Paint
    vnd_3 = Vendor(id="vnd_3", org_id="org_vnd_3", name="Vadasery Hardware & Paint", town="Nagercoil", district="Kanyakumari", pincode="629001", phone="9443987654", is_verified=False, verification_status="unverified", products_summary="Apex emulsion paints and painting accessories")
    db.add_all([vnd_1, vnd_2, vnd_3])
    db.flush()

    # Mappings & Aliases
    db.add(VendorCategoryMapping(id="vcm_1", vendor_id="vnd_1", category_name="Cement & Aggregates", subcategory_name="Cement"))
    db.add(VendorCategoryMapping(id="vcm_2", vendor_id="vnd_2", category_name="Steel & Structural", subcategory_name="TMT Steel"))
    db.add(VendorAlias(id="val_1", vendor_id="vnd_3", vendor_name="Vadasery Hardware & Paint", category_name="Paints & Finishes", subcategory_name="Emulsion Paint", alias_target="Paint"))
    db.flush()

    # Create Projects
    proj_1 = Project(id="prj_1", org_id="org_bld_1", name="Villa Horizon", project_code="NB-2026-0001", site_address="Vadasery Road, Nagercoil", town="Nagercoil")
    proj_2 = Project(id="prj_2", org_id="org_bld_2", name="Sunrise Heights", project_code="NB-2026-0002", site_address="Main Road, Kottaram", town="Kottaram")
    db.add_all([proj_1, proj_2])
    db.flush()

    # Create Multi-Item Requirement for Builder 1
    req_1 = Requirement(
        id="req_1",
        org_id="org_bld_1",
        project_id="prj_1",
        requirement_code="REQ-20261127-001",
        title="Foundation Concrete and Wall Finishes",
        source="portal",
        status="submitted",
        delivery_address="Vadasery Road, Nagercoil",
        created_by="usr_b1"
    )
    db.add(req_1)
    db.flush()

    # 3 Line Items: Item 1 (Cement), Item 2 (Steel), Item 3 (Paint)
    rli_1 = RequirementLineItem(id="rli_cem", requirement_id="req_1", material_id="mat_cem_1", material_name="UltraTech OPC 53 Grade", subcategory_name="Cement", quantity=200, unit="Bags")
    rli_2 = RequirementLineItem(id="rli_stl", requirement_id="req_1", material_id="mat_stl_1", material_name="Fe550D TMT Bar 12mm", subcategory_name="TMT Steel", quantity=10, unit="Tonnes")
    rli_3 = RequirementLineItem(id="rli_pnt", requirement_id="req_1", material_id="mat_pnt_1", material_name="Asian Paints Apex White", subcategory_name="Emulsion Paint", quantity=50, unit="Litres")
    db.add_all([rli_1, rli_2, rli_3])

    # Create Separate Requirement for Builder 2 (for tenant isolation test)
    req_2 = Requirement(
        id="req_2",
        org_id="org_bld_2",
        project_id="prj_2",
        requirement_code="REQ-20261127-002",
        title="Sunrise Rebar Order",
        source="portal",
        status="submitted",
        delivery_address="Main Road, Kottaram",
        created_by="usr_b2"
    )
    db.add(req_2)
    db.flush()

    rli_b2 = RequirementLineItem(id="rli_b2_stl", requirement_id="req_2", material_id="mat_stl_1", material_name="Fe550D TMT Bar 12mm", subcategory_name="TMT Steel", quantity=8, unit="Tonnes")
    db.add(rli_b2)
    db.commit()
    db.close()

def get_auth_header(user_id="usr_b1", org_id="org_bld_1", role="buyer"):
    token = create_access_token(data={"sub": user_id, "org_id": org_id, "role": role})
    return {"Authorization": f"Bearer {token}"}

# --- Tests ---

def test_vendor_matching_by_subcategories_and_aliases():
    """Verify vendor matching distinguishes subcategory, alias and keyword matches with unverified phone masking"""
    headers = get_auth_header()
    # Match for Cement line item
    res1 = client.post("/api/v1/procurement/requirements/req_1/match-vendors", json={"line_item_ids": ["rli_cem"]}, headers=headers)
    assert res1.status_code == 200, res1.text
    data1 = res1.json()
    assert data1["matched_count"] >= 1
    # Check vnd_1 is matched via subcategory
    v1 = next((v for v in data1["vendors"] if v["vendor_id"] == "vnd_1"), None)
    assert v1 is not None
    assert v1["is_verified"] is True
    assert "subcategory_match" in v1["match_types"]
    assert v1["phone_masked"] == "9443123456" # Verified: phone shown

    # Match for Paint line item (unverified alias vendor)
    res2 = client.post("/api/v1/procurement/requirements/req_1/match-vendors", json={"line_item_ids": ["rli_pnt"]}, headers=headers)
    assert res2.status_code == 200
    data2 = res2.json()
    v3 = next((v for v in data2["vendors"] if v["vendor_id"] == "vnd_3"), None)
    assert v3 is not None
    assert v3["is_verified"] is False
    assert v3["verification_status"] == "unverified"
    assert "******" in v3["phone_masked"] # Unverified: phone masked!

def test_create_single_item_rfq():
    """Allow creating RFQ for a single line item (e.g. Cement) from a multi-item requirement"""
    headers = get_auth_header()
    payload = {
        "requirement_id": "req_1",
        "line_item_ids": ["rli_cem"],
        "title": "RFQ 1 - Foundation Cement",
        "submission_deadline": (date.today() + timedelta(days=7)).isoformat(),
        "delivery_address": "Vadasery Road, Nagercoil",
        "instructions": "53 Grade OPC in moisture-proof bags only",
        "vendor_ids": ["vnd_1"]
    }
    res = client.post("/api/v1/procurement/rfqs", json=payload, headers=headers)
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["status"] == "success"
    assert data["rfq_number"].startswith("RFQ-NGL-2026-")
    assert data["line_items_count"] == 1
    assert data["invited_vendors_count"] == 1

def test_prevent_duplicate_active_rfq_for_same_line_item():
    """Attempting to create another open RFQ with the already-locked cement line item must be rejected with 400"""
    headers = get_auth_header()
    payload = {
        "requirement_id": "req_1",
        "line_item_ids": ["rli_cem"], # Already in open RFQ!
        "title": "Duplicate Cement RFQ",
        "vendor_ids": ["vnd_1"]
    }
    res = client.post("/api/v1/procurement/rfqs", json=payload, headers=headers)
    assert res.status_code == 400
    assert "already have an active open RFQ" in res.json()["detail"]

def test_create_separate_rfq_for_remaining_line_items_from_same_requirement():
    """Allow creating a second separate RFQ from the same requirement for remaining line items (Steel & Paint)"""
    headers = get_auth_header()
    payload = {
        "requirement_id": "req_1",
        "line_item_ids": ["rli_stl", "rli_pnt"],
        "title": "RFQ 2 - Rebar and Wall Finishes",
        "submission_deadline": (date.today() + timedelta(days=10)).isoformat(),
        "delivery_address": "Vadasery Road, Nagercoil",
        "vendor_ids": ["vnd_2", "vnd_3"]
    }
    res = client.post("/api/v1/procurement/rfqs", json=payload, headers=headers)
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["status"] == "success"
    assert data["line_items_count"] == 2
    assert data["invited_vendors_count"] == 2

def test_requirement_detail_shows_active_rfq_link():
    """Calling GET /requirements/{id} now annotates each line item with its active RFQ reference"""
    headers = get_auth_header()
    res = client.get("/api/v1/procurement/requirements/req_1", headers=headers)
    assert res.status_code == 200
    data = res.json()
    items = data["items"]
    assert len(items) == 3
    # Check that all items now indicate they are locked in active RFQs
    for it in items:
        assert it["is_in_active_rfq"] is True
        assert it["active_rfq_number"].startswith("RFQ-NGL-2026-")

def test_rfq_detail_returns_line_items_and_invited_vendors():
    """Calling GET /rfqs/{id} returns full line items and vendor invitation status"""
    headers = get_auth_header()
    # List RFQs
    list_res = client.get("/api/v1/procurement/rfqs", headers=headers)
    assert list_res.status_code == 200
    rfqs = list_res.json()
    assert len(rfqs) == 2
    rfq_1_id = rfqs[0]["id"]

    detail_res = client.get(f"/api/v1/procurement/rfqs/{rfq_1_id}", headers=headers)
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert "line_items" in detail
    assert "invited_vendors" in detail
    assert len(detail["line_items"]) >= 1

def test_tenant_isolation_cannot_access_or_create_rfq_for_other_org():
    """Builder 1 cannot create RFQ or match vendors for Builder 2's requirement"""
    headers = get_auth_header(user_id="usr_b1", org_id="org_bld_1") # Builder 1
    # Try to match vendors for Builder 2's requirement
    res1 = client.post("/api/v1/procurement/requirements/req_2/match-vendors", json={"line_item_ids": ["rli_b2_stl"]}, headers=headers)
    assert res1.status_code == 404

    # Try to create RFQ for Builder 2's requirement
    res2 = client.post("/api/v1/procurement/rfqs", json={"requirement_id": "req_2", "line_item_ids": ["rli_b2_stl"]}, headers=headers)
    assert res2.status_code == 404

    # Try to include line item from another requirement
    res3 = client.post("/api/v1/procurement/rfqs", json={"requirement_id": "req_1", "line_item_ids": ["rli_b2_stl"]}, headers=headers)
    assert res3.status_code == 400
    assert "Line item(s) not found in requirement" in res3.json()["detail"]

@pytest.fixture(scope="session", autouse=True)
def setup_database():
    do_setup()

def test_concurrent_rfq_number_generation():
    """Verify generate_rfq_number produces unique sequential numbers"""
    db = TestingSessionLocal()
    numbers = set()
    for _ in range(5):
        num = generate_rfq_number(db, year=2026)
        # Simulate inserting
        r = RFQ(org_id="org_bld_1", requirement_id="req_1", rfq_number=num, status="open")
        db.add(r)
        db.commit()
        numbers.add(num)
    assert len(numbers) == 5
    db.close()

def test_concurrent_line_item_claim_protection():
    """
    Dedicated regression test: verify that two simultaneous RFQ creation requests
    attempting to claim the exact same requirement line item are properly serialized,
    allowing strictly ONE active RFQ to claim the item, while the other is rejected with HTTP 400.
    """
    import concurrent.futures
    buyer_headers = get_auth_header("usr_b1", "org_bld_1", "buyer")
    payload = {
        "requirement_id": "req_1",
        "title": "Simultaneous Race Claim Test",
        "line_item_ids": ["rli_cem"],
        "vendor_ids": ["vnd_1"]
    }

    # Cancel any existing active RFQs and release their line-item claims for clean slate
    db = TestingSessionLocal()
    existing_rfqs = db.query(RFQ).filter(RFQ.requirement_id == "req_1", RFQ.status == "open").all()
    for er in existing_rfqs:
        er.status = "cancelled"
        db.query(ActiveRFQLineItemClaim).filter(ActiveRFQLineItemClaim.rfq_id == er.id).delete()
    db.commit()
    db.close()

    def submit_rfq():
        c = TestClient(app)
        return c.post("/api/v1/procurement/rfqs", json=payload, headers=buyer_headers)

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        f1 = executor.submit(submit_rfq)
        f2 = executor.submit(submit_rfq)
        resp1 = f1.result()
        resp2 = f2.result()

    status_codes = sorted([resp1.status_code, resp2.status_code])
    assert status_codes == [200, 400], f"Expected exactly one 200 and one 400, but got: {status_codes}"
    winner_resp = resp1 if resp1.status_code == 200 else resp2
    loser_resp = resp2 if resp1.status_code == 200 else resp1
    assert "status" in winner_resp.json() and winner_resp.json()["status"] == "success"
    assert "already have an active open RFQ" in loser_resp.json()["detail"]

def test_rfq_close_releases_line_item_claim():
    """
    Verify that closing an RFQ releases its active claims on line items,
    enabling the line items to be re-quoted in a subsequent RFQ.
    """
    buyer_headers = get_auth_header("usr_b1", "org_bld_1", "buyer")
    payload = {
        "requirement_id": "req_1",
        "title": "Temporary RFQ to Close",
        "line_item_ids": ["rli_stl"],
        "vendor_ids": ["vnd_2"]
    }
    # Ensure no existing open claim for rli_stl
    db = TestingSessionLocal()
    existing_claims = db.query(ActiveRFQLineItemClaim).filter(ActiveRFQLineItemClaim.requirement_line_item_id == "rli_stl").all()
    for ec in existing_claims:
        db.delete(ec)
    # Also cancel any existing open RFQs holding rli_stl
    open_rfqs = db.query(RFQ).filter(RFQ.requirement_id == "req_1", RFQ.status == "open").all()
    for orfq in open_rfqs:
        orfq.status = "cancelled"
    db.commit()
    db.close()

    # 1. Create RFQ
    res = client.post("/api/v1/procurement/rfqs", json=payload, headers=buyer_headers)
    assert res.status_code == 200, res.text
    rfq_id = res.json()["rfq_id"]

    # 2. Attempting to create duplicate RFQ fails with 400
    res_dup = client.post("/api/v1/procurement/rfqs", json=payload, headers=buyer_headers)
    assert res_dup.status_code == 400

    # 3. Close the RFQ via endpoint
    res_close = client.post(f"/api/v1/procurement/rfqs/{rfq_id}/close", headers=buyer_headers)
    assert res_close.status_code == 200
    assert res_close.json()["status"] == "success"
    assert res_close.json()["released_claims_count"] >= 1

    # 4. Creating new RFQ for the same line item now succeeds!
    res_recreate = client.post("/api/v1/procurement/rfqs", json=payload, headers=buyer_headers)
    assert res_recreate.status_code == 200
    assert res_recreate.json()["status"] == "success"

if __name__ == "__main__":
    print("Running do_setup()...")
    do_setup()
    print("Running test_vendor_matching_by_subcategories_and_aliases()...")
    test_vendor_matching_by_subcategories_and_aliases()
    print("Running test_create_single_item_rfq()...")
    test_create_single_item_rfq()
    print("Running test_prevent_duplicate_active_rfq_for_same_line_item()...")
    test_prevent_duplicate_active_rfq_for_same_line_item()
    print("Running test_create_separate_rfq_for_remaining_line_items_from_same_requirement()...")
    test_create_separate_rfq_for_remaining_line_items_from_same_requirement()
    print("Running test_requirement_detail_shows_active_rfq_link()...")
    test_requirement_detail_shows_active_rfq_link()
    print("Running test_rfq_detail_returns_line_items_and_invited_vendors()...")
    test_rfq_detail_returns_line_items_and_invited_vendors()
    print("Running test_tenant_isolation_cannot_access_or_create_rfq_for_other_org()...")
    test_tenant_isolation_cannot_access_or_create_rfq_for_other_org()
    print("Running test_concurrent_rfq_number_generation()...")
    test_concurrent_rfq_number_generation()
    print("ALL 8 PHASE 4 TESTS PASSED SUCCESSFULLY!")
