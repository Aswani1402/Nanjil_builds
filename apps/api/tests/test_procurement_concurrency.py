import os
import sys
import uuid
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event

from apps.api.src.core import security as sec
from apps.api.src.main import app
from apps.api.src.modules import procurement as proc_mod
from packages.db.models import (
    ActiveRFQLineItemClaim,
    DocumentCounter,
    Organization,
    Project,
    PurchaseOrder,
    PurchaseOrderItem,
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
from packages.db.session import DATABASE_URL, SessionLocal, engine

assert "neon" not in DATABASE_URL.lower(), f"Refusing to run against non-isolated DB: {DATABASE_URL}"

client = TestClient(app)


def _create_isolated_vendor(db, suffix: str):
    org_id = f"org_c10b_{suffix}"
    vnd_id = f"vnd_c10b_{suffix}"
    email = f"vend_c10b_{suffix}@example.com"
    pwd = f"VendPass@{suffix}"

    org = Organization(id=org_id, name=f"Concurrency Vendor {suffix}", slug=f"conc-{suffix}", org_type="vendor")
    db.add(org)
    db.flush()

    user = User(
        id=f"usr_c10b_{suffix}",
        org_id=org_id,
        email=email,
        hashed_password=sec.hash_password(pwd),
        full_name=f"Vendor {suffix}",
        role="vendor_admin",
        is_active=True,
    )
    db.add(user)

    vendor = Vendor(
        id=vnd_id,
        org_id=org_id,
        name=f"Concurrency Vendor {suffix}",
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


def _auth_headers(email: str, password: str) -> dict:
    resp = client.post("/api/v1/auth/login", data={"username": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _setup_open_rfq(num_vendors: int = 2, deadline_days_offset: int = 7):
    suf = uuid.uuid4().hex[:6]
    db = SessionLocal()
    try:
        vendors = [_create_isolated_vendor(db, f"{suf}_{i}") for i in range(num_vendors)]
    finally:
        db.close()

    buyer_h = _auth_headers("buyer@kbuilders.in", "Buyer@Kbuild2026")
    approver_h = _auth_headers("approver@kbuilders.in", "Approve@Kbuild2026")

    projects = client.get("/api/v1/projects", headers=buyer_h).json()
    project_id = projects[0]["id"]

    req_resp = client.post(
        "/api/v1/procurement/requirements",
        json={
            "project_id": project_id,
            "title": f"Task10B Concurrency Req {suf}",
            "delivery_address": "Plot 10, Nagercoil",
            "items": [
                {
                    "material_name": "OPC 53 Grade Cement",
                    "subcategory_name": "Cement, lime and binders",
                    "quantity": 100,
                    "unit": "Bags",
                }
            ],
        },
        headers=buyer_h,
    )
    assert req_resp.status_code == 200, req_resp.text
    req_id = req_resp.json()["requirement_id"]

    deadline = (datetime.now(timezone.utc).date() + timedelta(days=deadline_days_offset)).isoformat()
    rfq_resp = client.post(
        "/api/v1/procurement/rfqs",
        json={
            "requirement_id": req_id,
            "submission_deadline": deadline,
            "vendor_ids": [v["vendor_id"] for v in vendors],
        },
        headers=buyer_h,
    )
    assert rfq_resp.status_code == 200, rfq_resp.text
    rfq_id = rfq_resp.json()["rfq_id"]

    inv_resp = client.post(
        f"/api/v1/procurement/rfqs/{rfq_id}/invite-links",
        json={"vendor_ids": [v["vendor_id"] for v in vendors], "auto_match": False},
        headers=buyer_h,
    )
    assert inv_resp.status_code == 200, inv_resp.text
    tokens = {
        row["vendor_id"]: parse_qs(urlparse(row["signed_path"]).query)["t"][0]
        for row in inv_resp.json()["invited_vendors"]
    }
    return {
        "req_id": req_id,
        "rfq_id": rfq_id,
        "vendors": vendors,
        "tokens": tokens,
        "buyer_h": buyer_h,
        "approver_h": approver_h,
    }


def _quote_payload(
    rfq_id: str,
    invite_token: str,
    price_paise: int = 39000,
    material_name: str = "OPC 53 Grade Cement",
    quantity: int = 100,
    unit: str = "Bags",
):
    return {
        "rfq_id": rfq_id,
        "invite_token": invite_token,
        "delivery_paise": 100000,
        "payment_terms": "15 days net",
        "items": [
            {
                "material_name": material_name,
                "quantity": quantity,
                "unit": unit,
                "unit_price_paise": price_paise,
                "tax_rate_bps": 1800,
            }
        ],
    }


def test_concurrent_quote_submissions_and_revisions_preserve_unique_numbers():
    ctx = _setup_open_rfq(num_vendors=2)
    rfq_id = ctx["rfq_id"]
    va, vb = ctx["vendors"]

    def post_quote(v, price):
        c = TestClient(app)
        return c.post("/api/v1/procurement/quotes", json=_quote_payload(rfq_id, ctx["tokens"][v["vendor_id"]], price))

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(post_quote, va, 38500)
        f2 = pool.submit(post_quote, vb, 39500)
        r1, r2 = f1.result(), f2.result()

    assert r1.status_code == 200, r1.text
    assert r2.status_code == 200, r2.text
    assert r1.json()["quote_number"] != r2.json()["quote_number"]
    assert r1.json()["quote_number"].startswith(f"QTE-NGL-{datetime.now(timezone.utc).year}-")
    assert r2.json()["quote_number"].startswith(f"QTE-NGL-{datetime.now(timezone.utc).year}-")

    # Vendor A submits a revision cleanly
    rev_resp = client.post(
        "/api/v1/procurement/quotes",
        json=_quote_payload(rfq_id, ctx["tokens"][va["vendor_id"]], 37500),
    )
    assert rev_resp.status_code == 200, rev_resp.text
    assert rev_resp.json()["quote_number"] not in {r1.json()["quote_number"], r2.json()["quote_number"]}

    db = SessionLocal()
    try:
        quotes = db.query(Quote).filter(Quote.rfq_id == rfq_id).all()
        assert len(quotes) == 3
        assert len({q.quote_number for q in quotes}) == 3
        for q in quotes:
            assert db.query(QuoteLineItem).filter(QuoteLineItem.quote_id == q.id).count() == 1
        invs = db.query(RFQVendorInvitation).filter(RFQVendorInvitation.rfq_id == rfq_id).all()
        assert all(i.status == "quoted" and i.first_responded_at is not None for i in invs)
    finally:
        db.close()


def test_quote_number_unique_constraint_retry_and_floor_recovery(monkeypatch):
    ctx = _setup_open_rfq(num_vendors=1)
    va = ctx["vendors"][0]

    # Seed first quote cleanly
    r1 = client.post("/api/v1/procurement/quotes", json=_quote_payload(ctx["rfq_id"], ctx["tokens"][va["vendor_id"]], 38000))
    assert r1.status_code == 200
    existing_num = r1.json()["quote_number"]

    # Simulate two colliding candidates before returning fresh number
    calls = {"n": 0}
    orig_gen = proc_mod.generate_quote_number

    def flaky_gen(db, year=None):
        calls["n"] += 1
        if calls["n"] <= 2:
            return existing_num
        return orig_gen(db, year=year)

    monkeypatch.setattr(proc_mod, "generate_quote_number", flaky_gen)
    r2 = client.post("/api/v1/procurement/quotes", json=_quote_payload(ctx["rfq_id"], ctx["tokens"][va["vendor_id"]], 37000))
    assert r2.status_code == 200, r2.text
    assert calls["n"] == 3
    assert r2.json()["quote_number"] != existing_num


def test_quote_submission_races_and_after_close_or_deadline():
    # 1. Expired deadline rejected
    expired_ctx = _setup_open_rfq(num_vendors=1, deadline_days_offset=-1)
    v_exp = expired_ctx["vendors"][0]
    exp_resp = client.post(
        "/api/v1/procurement/quotes",
        json=_quote_payload(expired_ctx["rfq_id"], expired_ctx["tokens"][v_exp["vendor_id"]], 38000),
    )
    assert exp_resp.status_code == 400
    assert "deadline" in exp_resp.json()["detail"].lower()

    # 2. Close vs Quote race across threads -> after close, zero new quotes accepted
    ctx = _setup_open_rfq(num_vendors=2)
    va, vb = ctx["vendors"]
    barrier = threading.Barrier(2)

    def do_close():
        barrier.wait(timeout=5)
        return TestClient(app).post(f"/api/v1/procurement/rfqs/{ctx['rfq_id']}/close", headers=ctx["buyer_h"])

    def do_quote():
        barrier.wait(timeout=5)
        return TestClient(app).post(
            "/api/v1/procurement/quotes",
            json=_quote_payload(ctx["rfq_id"], ctx["tokens"][va["vendor_id"]], 38000),
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        fc = pool.submit(do_close)
        fq = pool.submit(do_quote)
        rc, rq = fc.result(), fq.result()

    assert rc.status_code == 200, rc.text
    # Quote submission either beat close cleanly (200) or lost to close cleanly (400)
    assert rq.status_code in (200, 400), rq.text

    # Any quote submitted strictly AFTER closure must be rejected with 400
    after_resp = client.post(
        "/api/v1/procurement/quotes",
        json=_quote_payload(ctx["rfq_id"], ctx["tokens"][vb["vendor_id"]], 39000),
    )
    assert after_resp.status_code == 400
    assert "closed" in after_resp.json()["detail"].lower()

    db = SessionLocal()
    try:
        rfq_row = db.query(RFQ).filter(RFQ.id == ctx["rfq_id"]).first()
        assert rfq_row.status == "closed"
        assert db.query(ActiveRFQLineItemClaim).filter(ActiveRFQLineItemClaim.rfq_id == ctx["rfq_id"]).count() == 0
        expected_quotes = 1 if rq.status_code == 200 else 0
        assert db.query(Quote).filter(Quote.rfq_id == ctx["rfq_id"]).count() == expected_quotes
    finally:
        db.close()


def test_quote_submission_rollback_on_line_item_or_invitation_failure(monkeypatch):
    ctx = _setup_open_rfq(num_vendors=1)
    va = ctx["vendors"][0]

    # Case A: Fail during QuoteLineItem insertion via SQLAlchemy before_flush hook
    def fail_on_qli_insert(session, flush_context, instances):
        for obj in session.new:
            if isinstance(obj, QuoteLineItem):
                raise RuntimeError("Simulated DB failure during QuoteLineItem insert")

    from sqlalchemy.orm import Session as SASession
    event.listen(SASession, "before_flush", fail_on_qli_insert)
    try:
        with pytest.raises(RuntimeError, match="QuoteLineItem"):
            client.post(
                "/api/v1/procurement/quotes",
                json=_quote_payload(ctx["rfq_id"], ctx["tokens"][va["vendor_id"]], 38000),
            )
    finally:
        event.remove(SASession, "before_flush", fail_on_qli_insert)

    db = SessionLocal()
    try:
        assert db.query(Quote).filter(Quote.rfq_id == ctx["rfq_id"]).count() == 0
        assert db.query(QuoteLineItem).join(Quote).filter(Quote.rfq_id == ctx["rfq_id"]).count() == 0
        inv = db.query(RFQVendorInvitation).filter(
            RFQVendorInvitation.rfq_id == ctx["rfq_id"], RFQVendorInvitation.vendor_id == va["vendor_id"]
        ).first()
        assert inv.status == "invited"
        req_row = db.query(Requirement).filter(Requirement.id == ctx["req_id"]).first()
        assert req_row.status != "quoted"
    finally:
        db.close()

    # Case B: Fail during _record_invitation_quoted
    def boom_inv(*args, **kwargs):
        raise RuntimeError("Simulated invitation update failure")

    monkeypatch.setattr(proc_mod, "_record_invitation_quoted", boom_inv)
    with pytest.raises(RuntimeError, match="invitation"):
        client.post(
            "/api/v1/procurement/quotes",
            json=_quote_payload(ctx["rfq_id"], ctx["tokens"][va["vendor_id"]], 38000),
        )

    db = SessionLocal()
    try:
        assert db.query(Quote).filter(Quote.rfq_id == ctx["rfq_id"]).count() == 0
        inv = db.query(RFQVendorInvitation).filter(
            RFQVendorInvitation.rfq_id == ctx["rfq_id"], RFQVendorInvitation.vendor_id == va["vendor_id"]
        ).first()
        assert inv.status == "invited"
        req_row = db.query(Requirement).filter(Requirement.id == ctx["req_id"]).first()
        assert req_row.status != "quoted"
    finally:
        db.close()


def test_concurrent_duplicate_award_same_and_different_quotes_and_post_award_quote():
    # Case A: Same quote awarded concurrently
    ctx1 = _setup_open_rfq(num_vendors=2)
    va1, vb1 = ctx1["vendors"]
    q1 = client.post("/api/v1/procurement/quotes", json=_quote_payload(ctx1["rfq_id"], ctx1["tokens"][va1["vendor_id"]], 38000)).json()["quote_id"]

    barrier1 = threading.Barrier(2)

    def award_q1():
        barrier1.wait(timeout=5)
        return TestClient(app).post(f"/api/v1/procurement/quotes/{q1}/award", json={"notes": "Concurrent same quote"}, headers=ctx1["approver_h"])

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(award_q1)
        f2 = pool.submit(award_q1)
        r_a, r_b = f1.result(), f2.result()

    statuses = sorted([r_a.status_code, r_b.status_code])
    assert statuses == [200, 400], f"Unexpected statuses: {[r_a.text, r_b.text]}"

    # Re-awarding already awarded quote also fails cleanly with 400
    repeat_award = client.post(f"/api/v1/procurement/quotes/{q1}/award", json={"notes": "Repeat"}, headers=ctx1["approver_h"])
    assert repeat_award.status_code == 400

    # Quote submitted while/after another quote was awarded fails cleanly with 400
    late_quote = client.post(
        "/api/v1/procurement/quotes",
        json=_quote_payload(ctx1["rfq_id"], ctx1["tokens"][vb1["vendor_id"]], 35000),
    )
    assert late_quote.status_code == 400
    assert "awarded" in late_quote.json()["detail"].lower()

    db = SessionLocal()
    try:
        assert db.query(PurchaseOrder).filter(PurchaseOrder.rfq_id == ctx1["rfq_id"]).count() == 1
        assert db.query(PurchaseOrder).filter(PurchaseOrder.quote_id == q1).count() == 1
        assert db.query(RFQ).filter(RFQ.id == ctx1["rfq_id"]).first().status == "awarded"
    finally:
        db.close()

    # Case B: Competing awards for DIFFERENT quotes on the same RFQ
    ctx2 = _setup_open_rfq(num_vendors=2)
    va2, vb2 = ctx2["vendors"]
    qa2 = client.post("/api/v1/procurement/quotes", json=_quote_payload(ctx2["rfq_id"], ctx2["tokens"][va2["vendor_id"]], 38000)).json()["quote_id"]
    qb2 = client.post("/api/v1/procurement/quotes", json=_quote_payload(ctx2["rfq_id"], ctx2["tokens"][vb2["vendor_id"]], 39000)).json()["quote_id"]

    barrier2 = threading.Barrier(2)

    def award_target(qid):
        barrier2.wait(timeout=5)
        return TestClient(app).post(f"/api/v1/procurement/quotes/{qid}/award", json={"notes": "Competing award"}, headers=ctx2["approver_h"])

    with ThreadPoolExecutor(max_workers=2) as pool:
        fa = pool.submit(award_target, qa2)
        fb = pool.submit(award_target, qb2)
        ra2, rb2 = fa.result(), fb.result()

    assert sorted([ra2.status_code, rb2.status_code]) == [200, 400], f"{ra2.text} vs {rb2.text}"
    db = SessionLocal()
    try:
        pos = db.query(PurchaseOrder).filter(PurchaseOrder.rfq_id == ctx2["rfq_id"]).all()
        assert len(pos) == 1
        awarded_quotes = db.query(Quote).filter(Quote.rfq_id == ctx2["rfq_id"], Quote.status == "awarded").all()
        assert len(awarded_quotes) == 1
        assert awarded_quotes[0].id == pos[0].quote_id
    finally:
        db.close()


def test_award_vs_close_race_and_award_after_close():
    # 1. Award after closure -> 400 and 0 POs
    ctx_closed = _setup_open_rfq(num_vendors=1)
    v = ctx_closed["vendors"][0]
    qid = client.post("/api/v1/procurement/quotes", json=_quote_payload(ctx_closed["rfq_id"], ctx_closed["tokens"][v["vendor_id"]], 38000)).json()["quote_id"]
    assert client.post(f"/api/v1/procurement/rfqs/{ctx_closed['rfq_id']}/close", headers=ctx_closed["buyer_h"]).status_code == 200
    bad_award = client.post(f"/api/v1/procurement/quotes/{qid}/award", json={}, headers=ctx_closed["approver_h"])
    assert bad_award.status_code == 400
    assert "closed" in bad_award.json()["detail"].lower()

    # 2. Award racing with Close -> strictly mutually exclusive
    ctx_race = _setup_open_rfq(num_vendors=1)
    vr = ctx_race["vendors"][0]
    qr = client.post("/api/v1/procurement/quotes", json=_quote_payload(ctx_race["rfq_id"], ctx_race["tokens"][vr["vendor_id"]], 38000)).json()["quote_id"]
    barrier = threading.Barrier(2)

    def run_award():
        barrier.wait(timeout=5)
        return TestClient(app).post(f"/api/v1/procurement/quotes/{qr}/award", json={}, headers=ctx_race["approver_h"])

    def run_close():
        barrier.wait(timeout=5)
        return TestClient(app).post(f"/api/v1/procurement/rfqs/{ctx_race['rfq_id']}/close", headers=ctx_race["buyer_h"])

    with ThreadPoolExecutor(max_workers=2) as pool:
        fa = pool.submit(run_award)
        fc = pool.submit(run_close)
        ra, rc = fa.result(), fc.result()

    assert sorted([ra.status_code, rc.status_code]) == [200, 400], f"award={ra.status_code}:{ra.text}, close={rc.status_code}:{rc.text}"
    db = SessionLocal()
    try:
        rfq_row = db.query(RFQ).filter(RFQ.id == ctx_race["rfq_id"]).first()
        po_cnt = db.query(PurchaseOrder).filter(PurchaseOrder.rfq_id == ctx_race["rfq_id"]).count()
        if ra.status_code == 200:
            assert rfq_row.status == "awarded" and po_cnt == 1
        else:
            assert rfq_row.status == "closed" and po_cnt == 0
    finally:
        db.close()


def test_award_rollback_on_po_and_po_item_and_status_failures():
    from sqlalchemy.orm import Session as SASession

    for fail_target, label in (
        (PurchaseOrder, "PurchaseOrder insert"),
        (PurchaseOrderItem, "PurchaseOrderItem insert"),
    ):
        ctx = _setup_open_rfq(num_vendors=1)
        v = ctx["vendors"][0]
        qid = client.post("/api/v1/procurement/quotes", json=_quote_payload(ctx["rfq_id"], ctx["tokens"][v["vendor_id"]], 38000)).json()["quote_id"]

        def fail_insert(session, flush_context, instances):
            for obj in session.new:
                if isinstance(obj, fail_target):
                    raise RuntimeError(f"Simulated {label} failure")

        event.listen(SASession, "before_flush", fail_insert)
        try:
            with pytest.raises(RuntimeError, match=fail_target.__name__):
                client.post(f"/api/v1/procurement/quotes/{qid}/award", json={}, headers=ctx["approver_h"])
        finally:
            event.remove(SASession, "before_flush", fail_insert)

        db = SessionLocal()
        try:
            assert db.query(PurchaseOrder).filter(PurchaseOrder.rfq_id == ctx["rfq_id"]).count() == 0
            assert db.query(Quote).filter(Quote.id == qid).first().status == "submitted"
            assert db.query(RFQ).filter(RFQ.id == ctx["rfq_id"]).first().status == "open"
            assert db.query(Requirement).filter(Requirement.id == ctx["req_id"]).first().status != "awarded"
        finally:
            db.close()


def test_po_number_concurrent_generation_and_historical_preservation(monkeypatch):
    # Verify concurrent awards across 3 independent RFQs produce distinct sequential PO numbers > QTE/PO historical baselines
    contexts = [_setup_open_rfq(num_vendors=1) for _ in range(3)]
    qids = []
    for c in contexts:
        v = c["vendors"][0]
        qids.append((c, client.post("/api/v1/procurement/quotes", json=_quote_payload(c["rfq_id"], c["tokens"][v["vendor_id"]], 38000)).json()["quote_id"]))

    # Inject a PO number collision on the first call to also verify po_number IntegrityError retry
    orig_gen_po = proc_mod.generate_po_number
    db = SessionLocal()
    existing_po = db.query(PurchaseOrder.po_number).first()
    db.close()
    collided = {"done": False}
    col_lock = threading.Lock()

    def flaky_po_num(sess, year=None):
        with col_lock:
            if not collided["done"] and existing_po:
                collided["done"] = True
                return existing_po[0]
        return orig_gen_po(sess, year=year)

    monkeypatch.setattr(proc_mod, "generate_po_number", flaky_po_num)

    barrier = threading.Barrier(3)

    def run_aw(item):
        c, qid = item
        barrier.wait(timeout=5)
        return TestClient(app).post(f"/api/v1/procurement/quotes/{qid}/award", json={}, headers=c["approver_h"])

    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(run_aw, qids))

    for r in results:
        assert r.status_code == 200, r.text
    po_nums = [r.json()["po_number"] for r in results]
    assert len(set(po_nums)) == 3
    for pn in po_nums:
        assert pn.startswith(f"PO-NGL-{datetime.now(timezone.utc).year}-")

    # Verify historical quotes without invitations (vnd_0001 / vnd_0002) and existing POs remain readable
    db = SessionLocal()
    try:
        uninvited_quotes = db.query(Quote).filter(
            ~Quote.rfq_id.in_(db.query(RFQVendorInvitation.rfq_id).filter(RFQVendorInvitation.vendor_id == Quote.vendor_id))
        ).count()
        assert uninvited_quotes >= 1
        assert db.query(PurchaseOrder).count() >= 14
    finally:
        db.close()


def test_create_rfq_savepoint_retry_preserves_transaction_and_unrelated_errors_not_masked(monkeypatch):
    # 1. Verify SAVEPOINT retry in create_rfq succeeds when rfq_number collides, without dropping transaction locks
    suf = uuid.uuid4().hex[:6]
    buyer_h = _auth_headers("buyer@kbuilders.in", "Buyer@Kbuild2026")
    approver_h = _auth_headers("approver@kbuilders.in", "Approve@Kbuild2026")
    projects = client.get("/api/v1/projects", headers=buyer_h).json()
    project_id = projects[0]["id"]

    req_resp = client.post(
        "/api/v1/procurement/requirements",
        json={
            "project_id": project_id,
            "title": f"Savepoint Req {suf}",
            "delivery_address": "Plot 22, Nagercoil",
            "items": [{"material_name": "TMT Steel 12mm", "subcategory_name": "Reinforcing steel", "quantity": 10, "unit": "Tonnes"}],
        },
        headers=buyer_h,
    )
    assert req_resp.status_code == 200, req_resp.text
    req_id = req_resp.json()["requirement_id"]

    db = SessionLocal()
    existing_rfq_num = db.query(RFQ.rfq_number).first()[0]
    vendor = _create_isolated_vendor(db, f"sp_{suf}")
    db.close()

    orig_gen_rfq = proc_mod.generate_rfq_number
    calls = {"n": 0}

    def flaky_rfq_num(sess, year=None):
        calls["n"] += 1
        if calls["n"] <= 2:
            return existing_rfq_num
        return orig_gen_rfq(sess, year=year)

    monkeypatch.setattr(proc_mod, "generate_rfq_number", flaky_rfq_num)
    rfq_resp = client.post(
        "/api/v1/procurement/rfqs",
        json={"requirement_id": req_id, "vendor_ids": [vendor["vendor_id"]]},
        headers=buyer_h,
    )
    assert rfq_resp.status_code == 200, rfq_resp.text
    assert calls["n"] == 3
    rfq_id = rfq_resp.json()["rfq_id"]
    assert rfq_resp.json()["rfq_number"] != existing_rfq_num

    # Restore real generator and test unrelated IntegrityError propagation (never masked as 409/400 concurrency conflict)
    monkeypatch.setattr(proc_mod, "generate_rfq_number", orig_gen_rfq)
    inv_resp = client.post(
        f"/api/v1/procurement/rfqs/{rfq_id}/invite-links",
        json={"vendor_ids": [vendor["vendor_id"]], "auto_match": False},
        headers=buyer_h,
    )
    assert inv_resp.status_code == 200, inv_resp.text
    token = parse_qs(urlparse(inv_resp.json()["invited_vendors"][0]["signed_path"]).query)["t"][0]

    from sqlalchemy.exc import IntegrityError
    from sqlalchemy.orm import Session as SASession

    class FakeOrig(Exception):
        pgcode = "23503"

    def fail_fk_quote(session, flush_context, instances):
        for obj in session.new:
            if isinstance(obj, QuoteLineItem):
                raise IntegrityError("INSERT INTO quote_line_items", {}, FakeOrig("FOREIGN KEY constraint failed"))

    event.listen(SASession, "before_flush", fail_fk_quote)
    try:
        with pytest.raises(IntegrityError):
            client.post("/api/v1/procurement/quotes", json=_quote_payload(rfq_id, token, 39000, "TMT Steel 12mm", 10, "Tonnes"))
    finally:
        event.remove(SASession, "before_flush", fail_fk_quote)

    # Normal quote still succeeds, then inject unrelated FK IntegrityError during award -> must propagate IntegrityError, not 409
    q_ok = client.post("/api/v1/procurement/quotes", json=_quote_payload(rfq_id, token, 39000, "TMT Steel 12mm", 10, "Tonnes"))
    assert q_ok.status_code == 200, q_ok.text
    qid = q_ok.json()["quote_id"]

    def fail_fk_po(session, flush_context, instances):
        for obj in session.new:
            if isinstance(obj, PurchaseOrderItem):
                raise IntegrityError("INSERT INTO purchase_order_items", {}, FakeOrig("FOREIGN KEY constraint failed"))

    event.listen(SASession, "before_flush", fail_fk_po)
    try:
        with pytest.raises(IntegrityError):
            client.post(f"/api/v1/procurement/quotes/{qid}/award", json={}, headers=approver_h)
    finally:
        event.remove(SASession, "before_flush", fail_fk_po)


def test_high_sequence_numbers_9999_10000_10001_and_large_no_truncation():
    db = SessionLocal()
    try:
        # Use isolated test year 2099 prefixes so existing 2026 counters are unaffected, while exercising
        # the exact _allocate_sequential_number / generate_* policy under concurrent threads.
        yr = 2099
        prefixes = {
            f"RFQ-NGL-{yr}-": (RFQ.rfq_number, proc_mod.generate_rfq_number),
            f"QTE-NGL-{yr}-": (Quote.quote_number, proc_mod.generate_quote_number),
            f"PO-NGL-{yr}-": (PurchaseOrder.po_number, proc_mod.generate_po_number),
        }
        for key in prefixes:
            row = db.query(DocumentCounter).filter(DocumentCounter.counter_key == key).first()
            if row:
                row.last_value = 9998
            else:
                db.add(DocumentCounter(counter_key=key, last_value=9998))
        db.commit()

        for key, (_col, gen_fn) in prefixes.items():
            assert gen_fn(db, year=yr) == f"{key}9999"
            assert gen_fn(db, year=yr) == f"{key}10000"
            assert gen_fn(db, year=yr) == f"{key}10001"
            db.commit()

        # Verify large value allocation >= 125,000 concurrently across threads
        q_key = f"QTE-NGL-{yr}-"
        row = db.query(DocumentCounter).filter(DocumentCounter.counter_key == q_key).first()
        row.last_value = 124999
        db.commit()
    finally:
        db.close()

    def alloc_concurrent(_):
        s = SessionLocal()
        try:
            val = proc_mod.generate_quote_number(s, year=2099)
            s.commit()
            return val
        finally:
            s.close()

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = sorted(pool.map(alloc_concurrent, range(4)))
    assert results == [
        "QTE-NGL-2099-125000",
        "QTE-NGL-2099-125001",
        "QTE-NGL-2099-125002",
        "QTE-NGL-2099-125003",
    ]
