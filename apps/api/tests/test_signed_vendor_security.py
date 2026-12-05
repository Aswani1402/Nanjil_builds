import os
import sys
import uuid
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from packages.db.session import DATABASE_URL, SessionLocal
from packages.db.models import (
    ActiveRFQLineItemClaim,
    AuditLog,
    Organization,
    Quote,
    QuoteLineItem,
    RFQ,
    RFQLineItem,
    RFQVendorInvitation,
    Requirement,
    RequirementLineItem,
    User,
    Vendor,
)
from apps.api.src.main import app
from apps.api.src.core import security as sec

# Safety guard: this security test suite must never execute against production Neon Postgres.
assert "neon" not in DATABASE_URL.lower(), f"Refusing to run tests against non-isolated database: {DATABASE_URL}"

client = TestClient(app)


def _create_vendor_account(db, suffix: str):
    org_id = f"org_sec_{suffix}"
    vnd_id = f"vnd_sec_{suffix}"
    email = f"vendor_{suffix}@example.com"
    pwd = f"VendorPass@{suffix}"

    org = Organization(id=org_id, name=f"Supplier {suffix} Enterprises", slug=f"supplier-{suffix}", org_type="vendor")
    db.add(org)
    db.flush()

    user = User(
        id=f"usr_sec_{suffix}",
        org_id=org_id,
        email=email,
        hashed_password=sec.hash_password(pwd),
        full_name=f"Vendor Admin {suffix}",
        role="vendor_admin",
        is_active=True,
    )
    db.add(user)

    vendor = Vendor(
        id=vnd_id,
        org_id=org_id,
        name=f"Supplier {suffix} Enterprises",
        phone=f"98421{uuid.uuid4().int % 100000:05d}",
        contact_person=f"Contact {suffix}",
        address="Nagercoil Industrial Estate",
        town="Nagercoil",
        pincode="629001",
        is_verified=True,
        verification_status="verified",
        whatsapp_opt_in=True,
    )
    db.add(vendor)
    db.commit()
    return {"org_id": org_id, "vendor_id": vnd_id, "email": email, "password": pwd}


def _setup_rfq_and_vendors():
    db = SessionLocal()
    try:
        suf = uuid.uuid4().hex[:6]
        va = _create_vendor_account(db, f"a_{suf}")
        vb = _create_vendor_account(db, f"b_{suf}")
    finally:
        db.close()

    buyer_login = client.post(
        "/api/v1/auth/login",
        data={"username": "buyer@kbuilders.in", "password": "Buyer@Kbuild2026"},
    )
    assert buyer_login.status_code == 200
    buyer_headers = {"Authorization": f"Bearer {buyer_login.json()['access_token']}"}

    projects = client.get("/api/v1/projects", headers=buyer_headers).json()
    assert len(projects) > 0
    project_id = projects[0]["id"]

    req_resp = client.post(
        "/api/v1/procurement/requirements",
        json={
            "project_id": project_id,
            "title": f"Security Test Indent {uuid.uuid4().hex[:4]}",
            "delivery_address": "Vadasery Site, Nagercoil",
            "items": [
                {
                    "material_name": "OPC 53 Grade Cement",
                    "subcategory_name": "Cement, lime and binders",
                    "quantity": 100,
                    "unit": "Bags",
                }
            ],
        },
        headers=buyer_headers,
    )
    assert req_resp.status_code == 200
    req_id = req_resp.json()["requirement_id"]

    rfq_resp1 = client.post("/api/v1/procurement/rfqs", json={"requirement_id": req_id}, headers=buyer_headers)
    assert rfq_resp1.status_code == 200
    rfq1_id = rfq_resp1.json()["rfq_id"]

    # Create a second independent RFQ to verify cross-RFQ token binding
    req_resp2 = client.post(
        "/api/v1/procurement/requirements",
        json={
            "project_id": project_id,
            "title": f"Cross-RFQ Indent {uuid.uuid4().hex[:4]}",
            "delivery_address": "Thuckalay Site, Kanyakumari",
            "items": [
                {
                    "material_name": "M-Sand Bulk",
                    "subcategory_name": "Sand and aggregates",
                    "quantity": 10,
                    "unit": "Units",
                }
            ],
        },
        headers=buyer_headers,
    )
    assert req_resp2.status_code == 200
    req2_id = req_resp2.json()["requirement_id"]
    rfq_resp2 = client.post(
        "/api/v1/procurement/rfqs",
        json={"requirement_id": req2_id},
        headers=buyer_headers,
    )
    assert rfq_resp2.status_code == 200
    rfq2_id = rfq_resp2.json()["rfq_id"]

    inv_resp = client.post(
        f"/api/v1/procurement/rfqs/{rfq1_id}/invite-links",
        json={"vendor_ids": [va["vendor_id"], vb["vendor_id"]], "auto_match": False},
        headers=buyer_headers,
    )
    assert inv_resp.status_code == 200
    invited_map = {v["vendor_id"]: v for v in inv_resp.json()["invited_vendors"]}
    token_a = parse_qs(urlparse(invited_map[va["vendor_id"]]["signed_path"]).query)["t"][0]
    token_b = parse_qs(urlparse(invited_map[vb["vendor_id"]]["signed_path"]).query)["t"][0]

    return {
        "buyer_headers": buyer_headers,
        "req1_id": req_id,
        "req2_id": req2_id,
        "rfq1_id": rfq1_id,
        "rfq2_id": rfq2_id,
        "vendor_a": va,
        "vendor_b": vb,
        "token_a": token_a,
        "token_b": token_b,
    }


def _cleanup_rfq_and_vendors(ctx: dict):
    db = SessionLocal()
    try:
        rfq_ids = [ctx["rfq1_id"], ctx["rfq2_id"]]
        req_ids = [ctx["req1_id"], ctx["req2_id"]]
        vendor_ids = [ctx["vendor_a"]["vendor_id"], ctx["vendor_b"]["vendor_id"]]
        org_ids = [ctx["vendor_a"]["org_id"], ctx["vendor_b"]["org_id"]]

        quote_ids = [q.id for q in db.query(Quote).filter(Quote.rfq_id.in_(rfq_ids)).all()]
        if quote_ids:
            db.query(QuoteLineItem).filter(QuoteLineItem.quote_id.in_(quote_ids)).delete(synchronize_session=False)
            db.query(Quote).filter(Quote.id.in_(quote_ids)).delete(synchronize_session=False)

        db.query(RFQVendorInvitation).filter(RFQVendorInvitation.rfq_id.in_(rfq_ids)).delete(synchronize_session=False)
        db.query(ActiveRFQLineItemClaim).filter(ActiveRFQLineItemClaim.rfq_id.in_(rfq_ids)).delete(synchronize_session=False)
        db.query(RFQLineItem).filter(RFQLineItem.rfq_id.in_(rfq_ids)).delete(synchronize_session=False)
        db.query(RFQ).filter(RFQ.id.in_(rfq_ids)).delete(synchronize_session=False)
        db.query(RequirementLineItem).filter(RequirementLineItem.requirement_id.in_(req_ids)).delete(synchronize_session=False)
        db.query(Requirement).filter(Requirement.id.in_(req_ids)).delete(synchronize_session=False)
        db.query(AuditLog).filter(AuditLog.entity_id.in_(rfq_ids + quote_ids)).delete(synchronize_session=False)
        db.query(Vendor).filter(Vendor.id.in_(vendor_ids)).delete(synchronize_session=False)
        db.query(User).filter(User.org_id.in_(org_ids)).delete(synchronize_session=False)
        db.query(Organization).filter(Organization.id.in_(org_ids)).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


@pytest.fixture
def sec_ctx():
    ctx = _setup_rfq_and_vendors()
    try:
        yield ctx
    finally:
        _cleanup_rfq_and_vendors(ctx)


def _quote_body(rfq_id: str, extra: dict):
    payload = {
        "rfq_id": rfq_id,
        "delivery_paise": 150000,
        "payment_terms": "15 days net",
        "items": [
            {
                "material_name": "OPC 53 Grade Cement",
                "quantity": 100,
                "unit": "Bags",
                "unit_price_paise": 41000,
                "tax_rate_bps": 1800,
            }
        ],
    }
    payload.update(extra)
    return payload


def test_unsigned_viewing_and_anonymous_submission_blocked(sec_ctx):
    ctx = sec_ctx
    rfq1_id = ctx["rfq1_id"]
    va = ctx["vendor_a"]

    # Unsigned GET works read-only without exposing vendor directory
    form_resp = client.get(f"/api/v1/procurement/public-form/{rfq1_id}")
    assert form_resp.status_code == 200
    body = form_resp.json()
    assert body["can_submit"] is False
    assert body["submission_mode"] == "read_only"
    assert body["invited_vendor"] is None
    assert body["vendors"] == []

    # Unsigned anonymous POST with explicit vendor_id -> 401
    r_anon_vid = client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"vendor_id": va["vendor_id"]}),
    )
    assert r_anon_vid.status_code == 401

    # Unsigned anonymous POST pretending to be custom vendor -> 401 and must NOT create vendor
    db = SessionLocal()
    before_count = db.query(Vendor).count()
    db.close()

    r_anon_custom = client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"vendor_id": "custom"}),
    )
    assert r_anon_custom.status_code == 401

    db = SessionLocal()
    after_count = db.query(Vendor).count()
    db.close()
    assert after_count == before_count


def test_signed_token_validation_and_anti_impersonation(sec_ctx, monkeypatch):
    ctx = sec_ctx
    rfq1_id = ctx["rfq1_id"]
    rfq2_id = ctx["rfq2_id"]
    va = ctx["vendor_a"]
    vb = ctx["vendor_b"]
    token_a = ctx["token_a"]

    # Tampered token rejected
    tampered = token_a[:-1] + ("A" if token_a[-1] != "A" else "B")
    assert client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"invite_token": tampered}),
    ).status_code == 403

    # Wrong-secret token rejected over HTTP
    saved_rfq_secret = os.environ.get("RFQ_INVITE_SECRET", "")
    monkeypatch.setenv("RFQ_INVITE_SECRET", "different_wrong_secret_for_signature_test_32ch")
    wrong_secret_tok = sec.create_vendor_invite_token(rfq1_id, va["vendor_id"])
    monkeypatch.setenv("RFQ_INVITE_SECRET", saved_rfq_secret)
    assert client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"invite_token": wrong_secret_tok}),
    ).status_code == 403

    # Logged-in builder gets read-only without ?t= and signed_link preview with valid ?t=
    builder_unsigned = client.get(f"/api/v1/procurement/public-form/{rfq1_id}", headers=ctx["buyer_headers"]).json()
    assert builder_unsigned["can_submit"] is False
    assert builder_unsigned["submission_mode"] == "read_only"

    builder_signed_preview = client.get(
        f"/api/v1/procurement/public-form/{rfq1_id}?t={token_a}",
        headers=ctx["buyer_headers"],
    ).json()
    assert builder_signed_preview["can_submit"] is True
    assert builder_signed_preview["submission_mode"] == "signed_link"
    assert builder_signed_preview["invited_vendor"]["id"] == va["vendor_id"]

    tampered_form = client.get(f"/api/v1/procurement/public-form/{rfq1_id}?t={tampered}").json()
    assert tampered_form["can_submit"] is False
    assert tampered_form["submission_mode"] == "read_only"
    assert tampered_form["invited_vendor"] is None

    # Expired token rejected
    expired_tok = sec.create_vendor_invite_token(rfq1_id, va["vendor_id"], ttl_seconds=-30)
    assert client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"invite_token": expired_tok}),
    ).status_code == 403

    # Cross-RFQ token rejected
    assert client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq2_id, {"invite_token": token_a}),
    ).status_code == 403

    # Vendor A signed token CANNOT be used with Vendor B's vendor_id or "custom"
    assert client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"invite_token": token_a, "vendor_id": vb["vendor_id"]}),
    ).status_code == 403

    assert client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"invite_token": token_a, "vendor_id": "custom"}),
    ).status_code == 403

    # Buyer account attempting uninvited quote submission -> 403
    assert client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"vendor_id": va["vendor_id"]}),
        headers=ctx["buyer_headers"],
    ).status_code == 403

    # Authenticated Vendor B cannot impersonate Vendor A or use Vendor A's invite token
    vb_login = client.post(
        "/api/v1/auth/login",
        data={"username": vb["email"], "password": vb["password"]},
    )
    assert vb_login.status_code == 200
    vb_headers = {"Authorization": f"Bearer {vb_login.json()['access_token']}"}

    assert client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"vendor_id": va["vendor_id"]}),
        headers=vb_headers,
    ).status_code == 403

    assert client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"invite_token": token_a}),
        headers=vb_headers,
    ).status_code == 403


def test_invitation_lifecycle_and_authenticated_vendor_workflow(sec_ctx):
    ctx = sec_ctx
    rfq1_id = ctx["rfq1_id"]
    va = ctx["vendor_a"]
    vb = ctx["vendor_b"]
    token_a = ctx["token_a"]

    db = SessionLocal()
    inv_initial = (
        db.query(RFQVendorInvitation)
        .filter(RFQVendorInvitation.rfq_id == rfq1_id, RFQVendorInvitation.vendor_id == va["vendor_id"])
        .first()
    )
    assert inv_initial is not None
    assert inv_initial.status == "invited"
    assert inv_initial.created_at is not None
    assert inv_initial.first_opened_at is None
    assert inv_initial.first_responded_at is None
    db.close()

    # First link open sets first_opened_at and locks vendor identity
    open1 = client.get(f"/api/v1/procurement/public-form/{rfq1_id}?t={token_a}")
    assert open1.status_code == 200
    open1_data = open1.json()
    assert open1_data["can_submit"] is True
    assert open1_data["submission_mode"] == "signed_link"
    assert open1_data["invited_vendor"]["id"] == va["vendor_id"]

    db = SessionLocal()
    inv_opened = (
        db.query(RFQVendorInvitation)
        .filter(RFQVendorInvitation.rfq_id == rfq1_id, RFQVendorInvitation.vendor_id == va["vendor_id"])
        .first()
    )
    assert inv_opened.status == "viewed"
    first_opened_ts = inv_opened.first_opened_at
    assert first_opened_ts is not None
    assert inv_opened.first_responded_at is None
    db.close()

    # Re-opening link preserves original first_opened_at
    open2 = client.get(f"/api/v1/procurement/public-form/{rfq1_id}?t={token_a}")
    assert open2.status_code == 200
    db = SessionLocal()
    inv_reopened = (
        db.query(RFQVendorInvitation)
        .filter(RFQVendorInvitation.rfq_id == rfq1_id, RFQVendorInvitation.vendor_id == va["vendor_id"])
        .first()
    )
    assert inv_reopened.first_opened_at == first_opened_ts
    db.close()

    # Valid signed-link submission without passing vendor_id derives vendor A server-side and sets first_responded_at
    sub1 = client.post("/api/v1/procurement/quotes", json=_quote_body(rfq1_id, {"invite_token": token_a}))
    assert sub1.status_code == 200

    db = SessionLocal()
    inv_quoted = (
        db.query(RFQVendorInvitation)
        .filter(RFQVendorInvitation.rfq_id == rfq1_id, RFQVendorInvitation.vendor_id == va["vendor_id"])
        .first()
    )
    assert inv_quoted.status == "quoted"
    assert inv_quoted.first_opened_at == first_opened_ts
    first_responded_ts = inv_quoted.first_responded_at
    assert first_responded_ts is not None
    db.close()

    # Vendor A can submit a revised quote using the same non-expired token without losing first_responded_at
    sub2 = client.post("/api/v1/procurement/quotes", json=_quote_body(rfq1_id, {"invite_token": token_a, "delivery_paise": 90000}))
    assert sub2.status_code == 200
    db = SessionLocal()
    inv_revised = (
        db.query(RFQVendorInvitation)
        .filter(RFQVendorInvitation.rfq_id == rfq1_id, RFQVendorInvitation.vendor_id == va["vendor_id"])
        .first()
    )
    assert inv_revised.first_responded_at == first_responded_ts
    db.close()

    # Legitimate authenticated Vendor B without invite token succeeds and derives vendor B from account
    vb_login = client.post(
        "/api/v1/auth/login",
        data={"username": vb["email"], "password": vb["password"]},
    )
    vb_headers = {"Authorization": f"Bearer {vb_login.json()['access_token']}"}
    vb_form = client.get(f"/api/v1/procurement/public-form/{rfq1_id}", headers=vb_headers)
    assert vb_form.status_code == 200
    assert vb_form.json()["can_submit"] is True
    assert vb_form.json()["submission_mode"] == "authenticated_vendor"
    assert vb_form.json()["invited_vendor"]["id"] == vb["vendor_id"]

    vb_quote = client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"delivery_paise": 100000}),
        headers=vb_headers,
    )
    assert vb_quote.status_code == 200

    # Authenticated Vendor A presenting Vendor A's own matching invite token also succeeds
    va_login = client.post(
        "/api/v1/auth/login",
        data={"username": va["email"], "password": va["password"]},
    )
    va_headers = {"Authorization": f"Bearer {va_login.json()['access_token']}"}
    va_match_quote = client.post(
        "/api/v1/procurement/quotes",
        json=_quote_body(rfq1_id, {"invite_token": token_a, "delivery_paise": 95000}),
        headers=va_headers,
    )
    assert va_match_quote.status_code == 200

    # RFQ detail reports timestamps
    rfq_detail = client.get(f"/api/v1/procurement/rfqs/{rfq1_id}", headers=ctx["buyer_headers"])
    assert rfq_detail.status_code == 200
    inv_details = {x["vendor_id"]: x for x in rfq_detail.json()["invited_vendors"]}
    assert inv_details[va["vendor_id"]]["first_opened_at"] is not None
    assert inv_details[va["vendor_id"]]["first_responded_at"] is not None


def test_signing_secrets_fail_closed_and_domain_separated(monkeypatch):
    # Remove/clear secrets -> fail closed with 500
    monkeypatch.setenv("JWT_SECRET_KEY", "")
    monkeypatch.setenv("SECRET_KEY", "")
    monkeypatch.setenv("RFQ_INVITE_SECRET", "")
    monkeypatch.setattr(sec.settings, "SECRET_KEY", "")
    monkeypatch.setattr(sec.settings, "RFQ_INVITE_SECRET", "")

    with pytest.raises(HTTPException) as exc:
        sec.get_jwt_signing_secret()
    assert exc.value.status_code == 500

    with pytest.raises(HTTPException) as exc_inv:
        sec.create_vendor_invite_token("rfq_1", "vnd_1")
    assert exc_inv.value.status_code == 500

    # Legacy hardcoded secret rejected
    monkeypatch.setenv("SECRET_KEY", "nanjilbuilds_super_secure_secret_key_kanyakumari_2026")
    with pytest.raises(HTTPException):
        sec.get_jwt_signing_secret()

    # Too short secret rejected
    monkeypatch.setenv("SECRET_KEY", "short_secret")
    with pytest.raises(HTTPException):
        sec.get_jwt_signing_secret()

    # Valid secret + distinct RFQ_INVITE_SECRET uses separated key
    monkeypatch.setenv("SECRET_KEY", "valid_test_session_secret_key_min_32chars_01")
    tok_derived = sec.create_vendor_invite_token("rfq_1", "vnd_1")
    assert sec.verify_vendor_invite_token(tok_derived, "rfq_1") == {"rfq_id": "rfq_1", "vendor_id": "vnd_1"}

    monkeypatch.setenv("RFQ_INVITE_SECRET", "dedicated_rfq_invite_hmac_secret_min_32chars_02")
    # Token signed with derived key fails verification once dedicated secret is configured
    assert sec.verify_vendor_invite_token(tok_derived, "rfq_1") is None
    tok_dedicated = sec.create_vendor_invite_token("rfq_1", "vnd_1")
    assert sec.verify_vendor_invite_token(tok_dedicated, "rfq_1") == {"rfq_id": "rfq_1", "vendor_id": "vnd_1"}


def test_task9_invite_only_competitor_privacy_and_status_deadline_guards(sec_ctx):
    from datetime import timedelta

    ctx = sec_ctx
    rfq1_id = ctx["rfq1_id"]
    rfq2_id = ctx["rfq2_id"]
    va = ctx["vendor_a"]
    vb = ctx["vendor_b"]
    token_a = ctx["token_a"]

    va_login = client.post("/api/v1/auth/login", data={"username": va["email"], "password": va["password"]})
    assert va_login.status_code == 200
    va_headers = {"Authorization": f"Bearer {va_login.json()['access_token']}"}

    vb_login = client.post("/api/v1/auth/login", data={"username": vb["email"], "password": vb["password"]})
    assert vb_login.status_code == 200
    vb_headers = {"Authorization": f"Bearer {vb_login.json()['access_token']}"}

    # 1-4: Builder sees both invitations; Vendor A sees ONLY Vendor A (never Vendor B phone/token/details)
    builder_detail = client.get(f"/api/v1/procurement/rfqs/{rfq1_id}", headers=ctx["buyer_headers"])
    assert builder_detail.status_code == 200
    assert len(builder_detail.json()["invited_vendors"]) == 2

    va_detail = client.get(f"/api/v1/procurement/rfqs/{rfq1_id}", headers=va_headers)
    assert va_detail.status_code == 200
    va_inv = va_detail.json()["invited_vendors"]
    assert len(va_inv) == 1
    assert va_inv[0]["vendor_id"] == va["vendor_id"]
    assert "signed_path" in va_inv[0]
    va_serialized = va_detail.text
    assert vb["vendor_id"] not in va_serialized
    assert vb["email"] not in va_serialized

    # Vendor A list_rfqs returns invited rfq1_id and excludes uninvited rfq2_id
    va_list_ids = [r["id"] for r in client.get("/api/v1/procurement/rfqs", headers=va_headers).json()]
    assert rfq1_id in va_list_ids
    assert rfq2_id not in va_list_ids

    # 5-6: Uninvited Vendor A on rfq2_id -> 403 on detail, 403 on POST, read_only on public-form
    assert client.get(f"/api/v1/procurement/rfqs/{rfq2_id}", headers=va_headers).status_code == 403
    uninv_form = client.get(f"/api/v1/procurement/public-form/{rfq2_id}", headers=va_headers).json()
    assert uninv_form["can_submit"] is False
    assert uninv_form["submission_mode"] == "read_only"
    assert client.post("/api/v1/procurement/quotes", json=_quote_body(rfq2_id, {}), headers=va_headers).status_code == 403

    # Orphaned token (valid signature for rfq2_id + va without DB invitation row) -> 403 & read_only
    orphan_tok = sec.create_vendor_invite_token(rfq2_id, va["vendor_id"])
    assert client.get(f"/api/v1/procurement/public-form/{rfq2_id}?t={orphan_tok}").json()["can_submit"] is False
    assert client.post("/api/v1/procurement/quotes", json=_quote_body(rfq2_id, {"invite_token": orphan_tok})).status_code == 403

    # Create unverified vendor org, unclaimed legacy vendor + spoofing vendor org (cleaned in finally)
    suf = uuid.uuid4().hex[:6]
    db = SessionLocal()
    extra_org_ids = []
    extra_vnd_ids = []
    extra_inv_ids = []
    try:
        # Unverified vendor org invited to rfq1_id
        unv = _create_vendor_account(db, f"unv_{suf}")
        extra_org_ids.append(unv["org_id"])
        extra_vnd_ids.append(unv["vendor_id"])
        db.query(Vendor).filter(Vendor.id == unv["vendor_id"]).update({"is_verified": False, "verification_status": "pending"})
        inv_unv = RFQVendorInvitation(rfq_id=rfq1_id, vendor_id=unv["vendor_id"], status="invited")
        db.add(inv_unv)
        db.flush()
        extra_inv_ids.append(inv_unv.id)

        # Unclaimed legacy vendor + spoof org with matching name
        legacy_id = f"vnd_leg_{suf}"
        legacy_vnd = Vendor(
            id=legacy_id,
            org_id=None,
            name=f"Legacy Claimable {suf}",
            phone="9842100099",
            town="Nagercoil",
            pincode="629001",
            is_verified=True,
            verification_status="verified",
            whatsapp_opt_in=True,
        )
        spoof_org_id = f"org_spoof_{suf}"
        spoof_org = Organization(id=spoof_org_id, name=f"Legacy Claimable {suf}", slug=f"spoof-{suf}", org_type="vendor")
        spoof_email = f"spoof_{suf}@example.com"
        spoof_pwd = f"SpoofPass@{suf}"
        spoof_user = User(
            id=f"usr_spoof_{suf}",
            org_id=spoof_org_id,
            email=spoof_email,
            hashed_password=sec.hash_password(spoof_pwd),
            full_name="Spoof Admin",
            role="vendor_admin",
            is_active=True,
        )
        db.add_all([legacy_vnd, spoof_org, spoof_user])
        extra_org_ids.append(spoof_org_id)
        extra_vnd_ids.append(legacy_id)
        db.commit()
    finally:
        db.close()

    try:
        unv_tok = client.post("/api/v1/auth/login", data={"username": unv["email"], "password": unv["password"]}).json()["access_token"]
        unv_headers = {"Authorization": f"Bearer {unv_tok}"}
        assert client.get(f"/api/v1/procurement/public-form/{rfq1_id}", headers=unv_headers).json()["can_submit"] is False
        assert client.post("/api/v1/procurement/quotes", json=_quote_body(rfq1_id, {}), headers=unv_headers).status_code == 403

        # 7: Spoof org cannot claim unclaimed legacy directory vendor by org name
        spoof_tok = client.post("/api/v1/auth/login", data={"username": spoof_email, "password": spoof_pwd}).json()["access_token"]
        spoof_headers = {"Authorization": f"Bearer {spoof_tok}"}
        spoof_form = client.get(f"/api/v1/procurement/public-form/{rfq1_id}", headers=spoof_headers).json()
        assert spoof_form["can_submit"] is False
        assert spoof_form["invited_vendor"] is None
        assert client.post("/api/v1/procurement/quotes", json=_quote_body(rfq1_id, {}), headers=spoof_headers).status_code == 403

        db = SessionLocal()
        assert db.query(Vendor).filter(Vendor.id == legacy_id).first().org_id is None
        db.close()

        # 12: Valid open RFQ accepts Vendor B authenticated quote
        ok_res = client.post("/api/v1/procurement/quotes", json=_quote_body(rfq1_id, {}), headers=vb_headers)
        assert ok_res.status_code == 200

        db = SessionLocal()
        initial_quote_count = db.query(Quote).filter(Quote.rfq_id == rfq1_id).count()
        assert initial_quote_count == 1
        db.close()

        # 8-11 & 14: Closed, awarded, cancelled, expired statuses reject submission and leave quotes untouched
        for bad_status in ("closed", "awarded", "cancelled", "expired"):
            db = SessionLocal()
            db.query(RFQ).filter(RFQ.id == rfq1_id).update({"status": bad_status})
            db.commit()
            db.close()

            bad_form = client.get(f"/api/v1/procurement/public-form/{rfq1_id}?t={token_a}").json()
            assert bad_form["can_submit"] is False
            assert bad_form["submission_mode"] == "read_only"
            assert client.post("/api/v1/procurement/quotes", json=_quote_body(rfq1_id, {"invite_token": token_a})).status_code == 400
            assert client.post("/api/v1/procurement/quotes", json=_quote_body(rfq1_id, {}), headers=va_headers).status_code == 400

        # Expired submission_deadline rejects submission
        db = SessionLocal()
        yesterday = datetime.now(timezone.utc).date() - timedelta(days=1)
        db.query(RFQ).filter(RFQ.id == rfq1_id).update({"status": "open", "submission_deadline": yesterday})
        db.commit()
        db.close()

        assert client.get(f"/api/v1/procurement/public-form/{rfq1_id}?t={token_a}").json()["can_submit"] is False
        assert client.post("/api/v1/procurement/quotes", json=_quote_body(rfq1_id, {"invite_token": token_a})).status_code == 400

        # 13-14: Awarded parent requirement rejects submission & does not revert to 'quoted'
        db = SessionLocal()
        tomorrow = datetime.now(timezone.utc).date() + timedelta(days=2)
        db.query(RFQ).filter(RFQ.id == rfq1_id).update({"status": "open", "submission_deadline": tomorrow})
        db.query(Requirement).filter(Requirement.id == ctx["req1_id"]).update({"status": "awarded"})
        db.commit()
        db.close()

        assert client.post("/api/v1/procurement/quotes", json=_quote_body(rfq1_id, {"invite_token": token_a})).status_code == 400

        db = SessionLocal()
        assert db.query(Requirement).filter(Requirement.id == ctx["req1_id"]).first().status == "awarded"
        assert db.query(Quote).filter(Quote.rfq_id == rfq1_id).count() == initial_quote_count
        db.close()
    finally:
        db = SessionLocal()
        try:
            db.query(RFQVendorInvitation).filter(RFQVendorInvitation.id.in_(extra_inv_ids)).delete(synchronize_session=False)
            db.query(Vendor).filter(Vendor.id.in_(extra_vnd_ids)).delete(synchronize_session=False)
            db.query(User).filter(User.org_id.in_(extra_org_ids)).delete(synchronize_session=False)
            db.query(Organization).filter(Organization.id.in_(extra_org_ids)).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()
