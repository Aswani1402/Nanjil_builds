import uuid
import pytest
from fastapi.testclient import TestClient

from apps.api.src.main import app
from packages.db.models import (
    Category,
    Material,
    MaterialAlias,
    Service,
    ServiceCategory,
    Subcategory,
    Vendor,
    VendorMaterialMapping,
    VendorServiceMapping,
)
from packages.db.session import SessionLocal

client = TestClient(app)


def _login(email: str, password: str) -> dict:
    resp = client.post("/api/v1/auth/login", data={"username": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_services_taxonomy_and_provider_filtering():
    suf = uuid.uuid4().hex[:6]
    db = SessionLocal()
    try:
        cat = ServiceCategory(
            id=f"scat_{suf}",
            name=f"Earthwork & Excavation {suf}",
            slug=f"earthwork-{suf}",
            description="Excavation and earthmoving rentals",
            sort_order=1,
            is_active=True,
        )
        db.add(cat)
        db.flush()

        svc_mapped = Service(
            id=f"svc_{suf}_1",
            service_category_id=cat.id,
            service_code=f"SRV-{suf}-01",
            name=f"JCB Backhoe Loader Rental {suf}",
            slug=f"jcb-backhoe-loader-rental-{suf}",
            provider_type="equipment_rental",
            pricing_unit="Hour",
            description="Hourly backhoe loader hire with operator",
            is_active=True,
        )
        svc_unmapped = Service(
            id=f"svc_{suf}_2",
            service_category_id=cat.id,
            service_code=f"SRV-{suf}-02",
            name=f"Zeta Quantum Geotech Assay {suf}",
            slug=f"zeta-quantum-geotech-assay-{suf}",
            provider_type="testing_lab",
            pricing_unit="Sample",
            description="Zeta unmapped specialty",
            is_active=True,
        )
        db.add_all([svc_mapped, svc_unmapped])

        v_verified = Vendor(
            id=f"vnd_sver_{suf}",
            name=f"Kanyakumari Earthmovers {suf}",
            phone="9842100111",
            town="Nagercoil",
            pincode="629001",
            is_verified=True,
            verification_status="verified",
            is_active=True,
            is_public_directory=True,
        )
        v_unverified = Vendor(
            id=f"vnd_sunv_{suf}",
            name=f"Thuckalay Fleet Rentals {suf}",
            phone="9842100222",
            town="Thuckalay",
            pincode="629175",
            is_verified=False,
            verification_status="unverified",
            is_active=True,
            is_public_directory=True,
        )
        v_hidden = Vendor(
            id=f"vnd_shid_{suf}",
            name=f"Shadow Private Fleet {suf}",
            phone="9842100333",
            town="Nagercoil",
            pincode="629001",
            is_verified=False,
            verification_status="unverified",
            is_active=True,
            is_public_directory=False,
        )
        db.add_all([v_verified, v_unverified, v_hidden])
        db.flush()

        db.add_all([
            VendorServiceMapping(
                vendor_id=v_verified.id,
                service_id=svc_mapped.id,
                mapping_status="verified",
                mapping_source="admin_approved",
                service_unit="Hour",
                is_active=True,
            ),
            VendorServiceMapping(
                vendor_id=v_unverified.id,
                service_id=svc_mapped.id,
                mapping_status="candidate",
                mapping_source="directory_import",
                service_unit="Hour",
                is_active=True,
            ),
            VendorServiceMapping(
                vendor_id=v_hidden.id,
                service_id=svc_mapped.id,
                mapping_status="verified",
                mapping_source="builder_external",
                service_unit="Hour",
                is_active=True,
            ),
        ])
        db.commit()
    finally:
        db.close()

    try:
        cats_resp = client.get("/api/v1/services/categories")
        assert cats_resp.status_code == 200
        found_cat = next((c for c in cats_resp.json() if c["id"] == f"scat_{suf}"), None)
        assert found_cat is not None
        assert found_cat["services_count"] == 2
        assert found_cat["verified_providers_count"] == 1
        assert found_cat["mapped_providers_count"] == 1 # only verified mappings are builder-visible

        list_resp = client.get(f"/api/v1/services?category_id=scat_{suf}&provider_type=equipment_rental")
        assert list_resp.status_code == 200
        assert list_resp.json()["total"] == 1
        assert list_resp.json()["items"][0]["service_code"] == f"SRV-{suf}-01"

        detail_resp = client.get(f"/api/v1/services/SRV-{suf}-01")
        assert detail_resp.status_code == 200
        assert detail_resp.json()["mapped_providers_count"] == 1

        # Builder-facing service vendors expose verified mappings only.
        vnd_resp = client.get(f"/api/v1/services/svc_{suf}_1/vendors")
        assert vnd_resp.status_code == 200
        rows = vnd_resp.json()["vendors"]
        ids = {r["vendor_id"] for r in rows}
        assert f"vnd_sver_{suf}" in ids
        assert f"vnd_sunv_{suf}" not in ids
        assert f"vnd_shid_{suf}" not in ids
        assert vnd_resp.json()["candidate_vendors"] == []
        assert vnd_resp.json()["candidate_count"] == 0

        # Verified-only filter
        ver_only_resp = client.get(f"/api/v1/services/svc_{suf}_1/vendors?verified_only=true")
        assert ver_only_resp.status_code == 200
        assert [r["vendor_id"] for r in ver_only_resp.json()["vendors"]] == [f"vnd_sver_{suf}"]

        # Empty mapped state for unmapped service
        empty_resp = client.get(f"/api/v1/services/svc_{suf}_2/vendors")
        assert empty_resp.status_code == 200
        assert empty_resp.json()["vendors"] == []
        assert empty_resp.json()["total_matched"] == 0

        # Unknown service returns 404
        assert client.get("/api/v1/services/svc_nonexistent_xyz").status_code == 404
    finally:
        cleanup_db = SessionLocal()
        try:
            cleanup_db.query(VendorServiceMapping).filter(VendorServiceMapping.service_id.in_([f"svc_{suf}_1", f"svc_{suf}_2"])).delete(synchronize_session=False)
            cleanup_db.query(Service).filter(Service.id.in_([f"svc_{suf}_1", f"svc_{suf}_2"])).delete(synchronize_session=False)
            cleanup_db.query(ServiceCategory).filter(ServiceCategory.id == f"scat_{suf}").delete(synchronize_session=False)
            cleanup_db.query(Vendor).filter(Vendor.id.in_([f"vnd_sver_{suf}", f"vnd_sunv_{suf}", f"vnd_shid_{suf}"])).delete(synchronize_session=False)
            cleanup_db.commit()
        finally:
            cleanup_db.close()


def test_material_alias_search_vendor_auth_and_no_limit5_fallback():
    suf = uuid.uuid4().hex[:6]
    db = SessionLocal()
    try:
        cat = db.query(Category).first()
        sub = db.query(Subcategory).filter(Subcategory.category_id == cat.id).first()
        mat = Material(
            id=f"mat_cc_{suf}",
            category_id=cat.id,
            subcategory_id=sub.id,
            material_code=f"MAT-{suf.upper()}",
            name=f"AAC Autoclaved Block 200mm {suf}",
            unit="Nos",
            grade_variant="600x200x200mm",
            is_active=True,
        )
        db.add(mat)
        db.flush()
        db.add(MaterialAlias(material_id=mat.id, alias_name=f"Siporex Lightweight Block {suf}", locale="en"))

        v = Vendor(
            id=f"vnd_mat_{suf}",
            name=f"Marthandam Masonry Mart {suf}",
            phone="9842100444",
            town="Marthandam",
            pincode="629165",
            is_verified=False,
            verification_status="unverified",
            is_active=True,
            is_public_directory=True,
        )
        db.add(v)
        db.flush()
        db.add(VendorMaterialMapping(
            vendor_id=v.id,
            material_id=mat.id,
            mapping_status="candidate",
            mapping_source="directory_import",
            vendor_unit="Nos",
            is_active=True,
        ))
        db.commit()
    finally:
        db.close()

    try:
        # Search by alias hits the persisted material
        alias_search = client.get(f"/api/v1/catalogue/materials?q=Siporex Lightweight Block {suf}")
        assert alias_search.status_code == 200
        assert any(m["id"] == f"mat_cc_{suf}" for m in alias_search.json()["items"])

        # Search by material_code
        code_search = client.get(f"/api/v1/catalogue/materials?q=MAT-{suf.upper()}")
        assert code_search.status_code == 200
        assert len(code_search.json()["items"]) == 1
        assert code_search.json()["items"][0]["grade_variant"] == "600x200x200mm"

        # Candidate mappings are not builder-visible.
        v_mat = client.get(f"/api/v1/vendors?material_id=mat_cc_{suf}")
        assert v_mat.status_code == 200
        assert not any(x["id"] == f"vnd_mat_{suf}" for x in v_mat.json()["items"])

        # Unauthenticated PUT /vendors/{id} must fail closed (401)
        put_unauth = client.put(f"/api/v1/vendors/vnd_mat_{suf}", json={"name": "Hijacked"})
        assert put_unauth.status_code == 401

        # No LIMIT 5 fallback on RFQ auto-invite when item has unmapped "General" subcategory
        buyer_h = _login("buyer@kbuilders.in", "Buyer@Kbuild2026")
        proj_id = client.get("/api/v1/projects", headers=buyer_h).json()[0]["id"]
        req_resp = client.post(
            "/api/v1/procurement/requirements",
            json={
                "project_id": proj_id,
                "title": f"Exotic Unmapped Specialty {suf}",
                "delivery_address": "Nagercoil Site",
                "items": [
                    {
                        "material_name": f"Custom Aerospace Titanium Bolts {suf}",
                        "subcategory_name": "General",
                        "quantity": 12,
                        "unit": "Nos",
                    }
                ],
            },
            headers=buyer_h,
        )
        assert req_resp.status_code == 200, req_resp.text
        rfq_resp = client.post(
            "/api/v1/procurement/rfqs",
            json={"requirement_id": req_resp.json()["requirement_id"]},
            headers=buyer_h,
        )
        assert rfq_resp.status_code == 200, rfq_resp.text
        inv_resp = client.post(
            f"/api/v1/procurement/rfqs/{rfq_resp.json()['rfq_id']}/invite-links",
            json={"auto_match": True},
            headers=buyer_h,
        )
        assert inv_resp.status_code == 200, inv_resp.text
        assert inv_resp.json()["invited_vendors"] == []
    finally:
        cleanup_db = SessionLocal()
        try:
            cleanup_db.query(VendorMaterialMapping).filter(VendorMaterialMapping.material_id == f"mat_cc_{suf}").delete(synchronize_session=False)
            cleanup_db.query(MaterialAlias).filter(MaterialAlias.material_id == f"mat_cc_{suf}").delete(synchronize_session=False)
            cleanup_db.query(Material).filter(Material.id == f"mat_cc_{suf}").delete(synchronize_session=False)
            cleanup_db.query(Vendor).filter(Vendor.id == f"vnd_mat_{suf}").delete(synchronize_session=False)
            cleanup_db.commit()
        finally:
            cleanup_db.close()
