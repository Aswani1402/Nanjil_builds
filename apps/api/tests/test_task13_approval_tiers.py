import os
import sys
import uuid

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

from fastapi.testclient import TestClient

from apps.api.src.main import app
from apps.api.src.core.security import hash_password
from packages.db.session import SessionLocal
from packages.db.models import Organization, Project, Quote, Requirement, RFQ, User

client = TestClient(app)

BUILDER_ORG = "org_bld_001"
BUILDER_PROJECT = "prj_ngl_001"
BUYER_USER = "usr_buyer_001"
VENDOR_ID = "vnd_0001"


def _login(username: str, password: str):
    res = client.post("/api/v1/auth/login", data={"username": username, "password": password})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _ensure_approver2():
    db = SessionLocal()
    try:
        if not db.query(User).filter(User.email == "approver2@kbuilders.in").first():
            db.add(
                User(
                    id="usr_appr_002_tier",
                    org_id=BUILDER_ORG,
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


def _mk_quote(total_paise: int) -> dict:
    suffix = uuid.uuid4().hex[:10]
    db = SessionLocal()
    try:
        req = Requirement(
            id=f"req_tier_{suffix}",
            requirement_code=f"REQ-TIER-{suffix}",
            org_id=BUILDER_ORG,
            project_id=BUILDER_PROJECT,
            title=f"Tier test {suffix}",
            source="portal",
            status="rfq_created",
            delivery_address="Nagercoil",
            created_by=BUYER_USER,
        )
        db.add(req)
        db.flush()
        rfq = RFQ(
            id=f"rfq_tier_{suffix}",
            org_id=BUILDER_ORG,
            requirement_id=req.id,
            rfq_number=f"RFQ-TIER-{suffix}",
            status="open",
            delivery_address="Nagercoil",
        )
        db.add(rfq)
        db.flush()
        quote = Quote(
            id=f"qte_tier_{suffix}",
            rfq_id=rfq.id,
            vendor_id=VENDOR_ID,
            quote_number=f"QTE-TIER-{suffix}",
            status="submitted",
            subtotal_paise=total_paise,
            tax_paise=0,
            delivery_paise=0,
            total_paise=total_paise,
            payment_terms="30 days net",
        )
        db.add(quote)
        db.commit()
        return {"quote_id": quote.id, "rfq_id": rfq.id}
    finally:
        db.close()


def _award(quote_id: str, headers: dict):
    return client.post(f"/api/v1/procurement/quotes/{quote_id}/award", json={"notes": "tier test"}, headers=headers)


def test_approval_threshold_boundaries():
    _ensure_approver2()
    buyer_h = _login("buyer@kbuilders.in", "Buyer@Kbuild2026")
    approver_h = _login("approver@kbuilders.in", "Approve@Kbuild2026")
    approver2_h = _login("approver2@kbuilders.in", "Approve2@Kbuild2026")

    # ₹50,000 exactly -> automatic under the default builder rule.
    q = _mk_quote(5_000_000)
    res = _award(q["quote_id"], buyer_h)
    assert res.status_code == 200, res.text
    assert res.json()["required_approvals"] == 0
    assert res.json()["po_status"] == "issued"

    # ₹50,001 -> one approver; a buyer cannot award.
    q = _mk_quote(5_000_001)
    assert _award(q["quote_id"], buyer_h).status_code == 403
    res = _award(q["quote_id"], approver_h)
    assert res.status_code == 200, res.text
    assert res.json()["required_approvals"] == 1
    assert res.json()["po_status"] == "issued"

    # ₹5,00,000 exactly -> still one approver.
    q = _mk_quote(50_000_000)
    assert _award(q["quote_id"], buyer_h).status_code == 403
    res = _award(q["quote_id"], approver_h)
    assert res.status_code == 200, res.text
    assert res.json()["required_approvals"] == 1
    assert res.json()["po_status"] == "issued"

    # ₹5,00,001 -> two distinct approvers.
    q = _mk_quote(50_000_001)
    assert _award(q["quote_id"], buyer_h).status_code == 403
    res = _award(q["quote_id"], approver_h)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["required_approvals"] == 2
    assert body["requires_second_approval"] is True
    assert body["po_status"] == "pending_approval"
    po_id = body["po_id"]

    # Same approver cannot fill both slots.
    assert client.post(
        f"/api/v1/procurement/purchase-orders/{po_id}/approvals",
        json={"reason": "duplicate"},
        headers=approver_h,
    ).status_code == 400

    second = client.post(
        f"/api/v1/procurement/purchase-orders/{po_id}/approvals",
        json={"reason": "second approver"},
        headers=approver2_h,
    )
    assert second.status_code == 200, second.text
    assert second.json()["issued"] is True
    assert second.json()["po_status"] == "issued"

    approvals = client.get(f"/api/v1/procurement/purchase-orders/{po_id}/approvals", headers=buyer_h)
    assert approvals.status_code == 200
    assert len(approvals.json()["approvals"]) == 2


def test_approval_policy_is_configurable_per_builder_org():
    db = SessionLocal()
    try:
        org = db.query(Organization).filter(Organization.id == BUILDER_ORG).first()
        original_auto = int(org.auto_approve_under_paise or 0)
        original_second = int(org.second_approval_above_paise or 0)
        org.auto_approve_under_paise = 10_000_000  # ₹1,00,000
        org.second_approval_above_paise = 100_000_000  # ₹10,00,000
        db.commit()
    finally:
        db.close()

    try:
        buyer_h = _login("buyer@kbuilders.in", "Buyer@Kbuild2026")
        q = _mk_quote(8_000_000)  # ₹80,000 -> now inside the auto-approval band
        res = _award(q["quote_id"], buyer_h)
        assert res.status_code == 200, res.text
        assert res.json()["required_approvals"] == 0
    finally:
        db = SessionLocal()
        try:
            org = db.query(Organization).filter(Organization.id == BUILDER_ORG).first()
            org.auto_approve_under_paise = original_auto
            org.second_approval_above_paise = original_second
            db.commit()
        finally:
            db.close()
