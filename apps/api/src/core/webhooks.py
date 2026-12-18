import base64
import hashlib
import hmac
import json
import os
import secrets
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional
from urllib.parse import quote as url_quote

from sqlalchemy.orm import Session

from apps.api.src.core.security import create_vendor_invite_token, get_jwt_signing_secret
from packages.db.models import (
    ExternalVendorReference,
    Integration,
    PurchaseOrder,
    PurchaseOrderItem,
    Quote,
    QuoteLineItem,
    RFQ,
    RFQVendorInvitation,
    Requirement,
    Vendor,
    WebhookDelivery,
    WebhookEndpoint,
    WebhookScheduledJob,
)

RETRY_DELAYS_SECONDS = [60, 300, 1800, 7200, 43200] # 1m, 5m, 30m, 2h, 12h
DEFAULT_COMPARISON_WINDOW_MINUTES = 30
MAX_COMPARISON_WINDOW_MINUTES = 1440


def resolve_comparison_window_minutes(intg: Integration, rfq: Optional[RFQ] = None) -> int:
    """Resolve the quotation window: per-RFQ override, else integration default (30), 0 = immediate."""
    override = getattr(rfq, "comparison_window_minutes", None) if rfq is not None else None
    if override is not None:
        try:
            val = int(override)
        except (TypeError, ValueError):
            val = None
        if val is not None and val >= 0:
            return min(val, MAX_COMPARISON_WINDOW_MINUTES)
    raw = getattr(intg, "comparison_window_minutes", None)
    if raw is None:
        return DEFAULT_COMPARISON_WINDOW_MINUTES
    try:
        base = int(raw)
    except (TypeError, ValueError):
        base = DEFAULT_COMPARISON_WINDOW_MINUTES
    return min(max(base, 0), MAX_COMPARISON_WINDOW_MINUTES)


def _get_encryption_key() -> bytes:
    raw = (os.getenv("INTEGRATION_ENCRYPTION_KEY") or "").strip()
    if raw:
        return hashlib.sha256(raw.encode("utf-8")).digest()
    base = get_jwt_signing_secret().encode("utf-8")
    return hmac.new(base, b"nanjilbuilds:webhook_secret_enc:v1", hashlib.sha256).digest()


def _keystream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        block = hmac.new(enc_key, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest()
        out.extend(block)
        counter += 1
    return bytes(out[:length])


def _get_fernet() -> "Fernet":
    """Derive a Fernet key (32 url-safe bytes) from the configured secret material."""
    from cryptography.fernet import Fernet

    raw = (
        os.getenv("WEBHOOK_ENCRYPTION_KEY")
        or os.getenv("INTEGRATION_ENCRYPTION_KEY")
        or ""
    ).strip()
    if not raw:
        raw = get_jwt_signing_secret()
    if not raw:
        raise ValueError("No secret material configured for webhook encryption")
    key = base64.urlsafe_b64encode(hashlib.sha256(raw.encode("utf-8")).digest())
    return Fernet(key)


def encrypt_webhook_secret(plaintext: str) -> str:
    """Encrypt a webhook signing secret with Fernet (authenticated encryption)."""
    token = _get_fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")
    return f"fernet_v1:{token}"


def _decrypt_legacy_enc_v1(blob: str) -> str:
    """Backward-compatible decryption for secrets written by the previous custom cipher."""
    raw = base64.urlsafe_b64decode(blob.encode("ascii"))
    if len(raw) < 48:
        raise ValueError("Corrupted webhook secret payload")
    nonce, ct, tag = raw[:16], raw[16:-32], raw[-32:]
    enc_key = _get_encryption_key()
    expected_tag = hmac.new(enc_key, b"tag:" + nonce + ct, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected_tag):
        raise ValueError("Webhook secret authentication tag mismatch")
    ks = _keystream(enc_key, nonce, len(ct))
    pt = bytes(a ^ b for a, b in zip(ct, ks))
    return pt.decode("utf-8")


def decrypt_webhook_secret(ciphertext: str) -> str:
    """Decrypt a stored webhook signing secret.

    New values use standard Fernet authenticated encryption; legacy `enc_v1:` values
    remain readable so existing deployments can migrate without data loss.
    """
    if ciphertext.startswith("fernet_v1:"):
        from cryptography.fernet import InvalidToken

        try:
            return _get_fernet().decrypt(ciphertext[len("fernet_v1:"):].encode("ascii")).decode("utf-8")
        except InvalidToken as exc:
            raise ValueError("Webhook secret authentication failed") from exc
    if ciphertext.startswith("enc_v1:"):
        return _decrypt_legacy_enc_v1(ciphertext[len("enc_v1:"):])
    raise ValueError("Unsupported webhook secret encoding")


def sign_webhook_payload(secret: str, timestamp: int, raw_body: bytes) -> str:
    signed = f"{timestamp}.".encode("utf-8") + raw_body
    digest = hmac.new(secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def verify_webhook_signature(
    secret: str,
    timestamp_header: Optional[str],
    signature_header: Optional[str],
    raw_body: bytes,
    *,
    tolerance_seconds: int = 300,
    now: Optional[int] = None,
) -> bool:
    """Validate an inbound NanjilBuilds webhook signature and reject stale replay attempts.

    Consumers should call this with the raw request body *before* JSON parsing. The
    signed value is ``<unix_timestamp>.<raw_body>`` using HMAC-SHA256. Timestamps outside
    the tolerance window are rejected even when the signature itself is valid.
    """
    if not timestamp_header or not signature_header:
        return False
    try:
        timestamp = int(timestamp_header)
    except (TypeError, ValueError):
        return False
    current = int(time.time()) if now is None else int(now)
    if tolerance_seconds < 0 or abs(current - timestamp) > tolerance_seconds:
        return False
    expected = sign_webhook_payload(secret, timestamp, raw_body)
    return hmac.compare_digest(expected, signature_header.strip())


def _default_http_post(url: str, body_bytes: bytes, headers: Dict[str, str], timeout: float = 5.0) -> tuple[int, str]:
    req = urllib.request.Request(url, data=body_bytes, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            resp_body = resp.read(512).decode("utf-8", errors="replace")
            return int(resp.status), resp_body
    except urllib.error.HTTPError as exc:
        err_body = exc.read(512).decode("utf-8", errors="replace") if exc.fp else str(exc)
        return int(exc.code), err_body


# Monkeypatchable transport hook for deterministic tests
http_post_transport: Callable[[str, bytes, Dict[str, str], float], tuple[int, str]] = _default_http_post


def _public_base_url() -> str:
    return (os.getenv("NANJIL_PUBLIC_BASE_URL") or "https://nanjilbuilds.in").rstrip("/")


def build_rfq_comparison_data(db: Session, rfq: RFQ) -> dict:
    """Build deterministic quote comparison summary for Portal API, Integration API, and Webhooks."""
    quotes = db.query(Quote).filter(Quote.rfq_id == rfq.id).all()
    if not quotes:
        return {
            "rfq_id": rfq.id,
            "rfq_number": rfq.rfq_number,
            "revision": getattr(rfq, "revision", 1) or 1,
            "status": rfq.status,
            "quotes_count": 0,
            "suppliers_quoted": [],
            "comparison_matrix": [],
            "recommendation": None,
        }

    ext_refs = {
        r.shadow_vendor_id: r.external_vendor_ref
        for r in db.query(ExternalVendorReference).filter(ExternalVendorReference.org_id == rfq.org_id).all()
    }
    summaries = []
    for q in quotes:
        v = db.query(Vendor).filter(Vendor.id == q.vendor_id).first()
        lines = db.query(QuoteLineItem).filter(QuoteLineItem.quote_id == q.id).all()
        line_dict = {}
        line_list = []
        for li in lines:
            item_entry = {
                "quote_line_item_id": li.id,
                "requirement_line_item_id": li.requirement_line_item_id,
                "material_id": getattr(li, "material_id", None),
                "material_name": li.material_name,
                "brand": getattr(li, "brand", None),
                "quantity": int(li.quantity),
                "unit": li.unit,
                "unit_price_paise": int(li.unit_price_paise),
                "unit_price_inr": f"₹{li.unit_price_paise / 100:,.2f}",
                "tax_rate_bps": int(li.tax_rate_bps),
                "tax_rate_percent": li.tax_rate_bps / 100.0,
                "tax_paise": int(li.tax_paise),
                "total_paise": int(li.total_paise),
                "brand_id": getattr(li, "brand_id", None),
                "product_id": getattr(li, "product_id", None),
                "product_variant_id": getattr(li, "product_variant_id", None),
                "orderable_variant_id": getattr(li, "orderable_variant_id", None),
                "selected_product_label": getattr(li, "selected_product_label", None),
                "selected_variant_label": getattr(li, "selected_variant_label", None),
            }
            line_dict[li.material_name] = item_entry
            line_list.append(item_entry)

        summaries.append({
            "quote_id": q.id,
            "quote_number": q.quote_number,
            "status": q.status,
            "vendor_id": q.vendor_id,
            "external_vendor_ref": ext_refs.get(q.vendor_id),
            "vendor_source": "external" if q.vendor_id in ext_refs else "nanjilbuilds",
            "vendor_name": v.name if v else "Unknown",
            "vendor_town": v.town if v else "",
            "is_verified": bool(v.is_verified) if v else False,
            "subtotal_paise": int(q.subtotal_paise),
            "tax_paise": int(q.tax_paise),
            "delivery_paise": int(q.delivery_paise),
            "total_paise": int(q.total_paise),
            "total_inr": f"₹{q.total_paise / 100:,.2f}",
            "payment_terms": q.payment_terms,
            "delivery_timeline": getattr(q, "delivery_timeline", None),
            "valid_until": q.valid_until.isoformat() if q.valid_until else None,
            "submitted_at": q.created_at.isoformat() if q.created_at else None,
            "line_items": line_dict,
            "items": line_list,
        })

    summaries.sort(key=lambda x: x["total_paise"])
    best = summaries[0]
    return {
        "rfq_id": rfq.id,
        "rfq_number": rfq.rfq_number,
        "revision": getattr(rfq, "revision", 1) or 1,
        "status": rfq.status,
        "quotes_count": len(summaries),
        "suppliers_quoted": [s["vendor_name"] for s in summaries],
        "comparison_matrix": summaries,
        "recommendation": {
            "recommended_quote_id": best["quote_id"],
            "vendor_name": best["vendor_name"],
            "lowest_total_inr": best["total_inr"],
            "reason": "Lowest landed commercial price based on vendor-declared tax rates and local delivery.",
        },
    }


def _build_rfq_created_payload(db: Session, rfq: RFQ, req_obj: Optional[Requirement]) -> dict:
    invs = db.query(RFQVendorInvitation).filter(RFQVendorInvitation.rfq_id == rfq.id).all()
    ext_map = {
        r.shadow_vendor_id: r
        for r in db.query(ExternalVendorReference).filter(ExternalVendorReference.org_id == rfq.org_id).all()
    }
    base_url = _public_base_url()
    quote_links = []
    for inv in invs:
        tok = create_vendor_invite_token(rfq.id, inv.vendor_id)
        signed_path = f"/quote/{rfq.id}?t={url_quote(tok, safe='')}"
        v = db.query(Vendor).filter(Vendor.id == inv.vendor_id).first()
        ext = ext_map.get(inv.vendor_id)
        quote_links.append({
            "vendor_source": "external" if ext else "nanjilbuilds",
            "vendor_ref": ext.external_vendor_ref if ext else inv.vendor_id,
            "vendor_id": inv.vendor_id,
            "vendor_name": ext.vendor_name if ext else (v.name if v else "Supplier"),
            "signed_path": signed_path,
            "url": f"{base_url}{signed_path}",
        })
    return {
        "builder_reference": req_obj.external_id if req_obj else None,
        "nanjil_requirement_id": req_obj.requirement_code if req_obj else rfq.requirement_id,
        "requirement_id": rfq.requirement_id,
        "nanjil_rfq_id": rfq.rfq_number,
        "rfq_id": rfq.id,
        "revision": getattr(rfq, "revision", 1) or 1,
        "quote_links": quote_links,
    }


def _build_quote_received_payload(db: Session, rfq: RFQ, req_obj: Optional[Requirement], quote: Quote) -> dict:
    v = db.query(Vendor).filter(Vendor.id == quote.vendor_id).first()
    ext = db.query(ExternalVendorReference).filter(
        ExternalVendorReference.org_id == rfq.org_id,
        ExternalVendorReference.shadow_vendor_id == quote.vendor_id,
    ).first()
    lines = db.query(QuoteLineItem).filter(QuoteLineItem.quote_id == quote.id).all()
    comp = build_rfq_comparison_data(db, rfq)
    return {
        "builder_reference": req_obj.external_id if req_obj else None,
        "nanjil_requirement_id": req_obj.requirement_code if req_obj else rfq.requirement_id,
        "nanjil_rfq_id": rfq.rfq_number,
        "rfq_id": rfq.id,
        "revision": getattr(rfq, "revision", 1) or 1,
        "quote": {
            "quote_id": quote.quote_number,
            "id": quote.id,
            "quote_number": quote.quote_number,
            "vendor": {
                "vendor_id": quote.vendor_id,
                "vendor_ref": ext.external_vendor_ref if ext else quote.vendor_id,
                "vendor_source": "external" if ext else "nanjilbuilds",
                "name": v.name if v else "Supplier",
            },
            "items": [
                {
                    "requirement_line_item_id": li.requirement_line_item_id,
                    "material_id": getattr(li, "material_id", None),
                    "material": li.material_name,
                    "brand": getattr(li, "brand", None),
                    "requested_quantity": int(li.quantity),
                    "requested_unit": li.unit,
                    "quoted_unit_rate_paise": int(li.unit_price_paise),
                    "quoted_unit_rate": li.unit_price_paise / 100.0,
                    "gst_percent": li.tax_rate_bps / 100.0,
                    "tax_paise": int(li.tax_paise),
                    "line_amount_paise": int(li.tax_basis_paise),
                    "line_amount": li.tax_basis_paise / 100.0,
                    "line_total_paise": int(li.total_paise),
                    "brand_id": getattr(li, "brand_id", None),
                    "product_id": getattr(li, "product_id", None),
                    "product_variant_id": getattr(li, "product_variant_id", None),
                    "orderable_variant_id": getattr(li, "orderable_variant_id", None),
                    "selected_product_label": getattr(li, "selected_product_label", None),
                    "selected_variant_label": getattr(li, "selected_variant_label", None),
                }
                for li in lines
            ],
            "subtotal_paise": int(quote.subtotal_paise),
            "subtotal": quote.subtotal_paise / 100.0,
            "gst_amount_paise": int(quote.tax_paise),
            "gst_amount": quote.tax_paise / 100.0,
            "delivery_charges_paise": int(quote.delivery_paise),
            "delivery_charges": quote.delivery_paise / 100.0,
            "delivery_timeline": getattr(quote, "delivery_timeline", None),
            "payment_terms": quote.payment_terms,
            "valid_until": quote.valid_until.isoformat() if quote.valid_until else None,
            "total_amount_paise": int(quote.total_paise),
            "total_amount": quote.total_paise / 100.0,
            "currency": "INR",
            "submitted_at": quote.created_at.isoformat() if quote.created_at else datetime.now(timezone.utc).isoformat(),
        },
        "comparison_summary": {
            "quotes_count": comp["quotes_count"],
            "recommendation": comp["recommendation"],
            "ranked_quotes": [
                {
                    "quote_id": item["quote_id"],
                    "quote_number": item["quote_number"],
                    "vendor_name": item["vendor_name"],
                    "external_vendor_ref": item["external_vendor_ref"],
                    "total_paise": item["total_paise"],
                    "delivery_paise": item["delivery_paise"],
                    "delivery_timeline": item["delivery_timeline"],
                }
                for item in comp["comparison_matrix"]
            ],
        },
    }


def _build_purchase_order_payload(
    db: Session,
    po: PurchaseOrder,
    rfq: Optional[RFQ],
    req_obj: Optional[Requirement],
    extra_data: Optional[dict] = None,
) -> dict:
    v = db.query(Vendor).filter(Vendor.id == po.vendor_id).first()
    ext = db.query(ExternalVendorReference).filter(
        ExternalVendorReference.org_id == po.org_id,
        ExternalVendorReference.shadow_vendor_id == po.vendor_id,
    ).first()
    po_items = db.query(PurchaseOrderItem).filter(PurchaseOrderItem.purchase_order_id == po.id).all()
    payload: Dict[str, Any] = {
        "builder_reference": req_obj.external_id if req_obj else None,
        "nanjil_requirement_id": req_obj.requirement_code if req_obj else (rfq.requirement_id if rfq else None),
        "nanjil_rfq_id": rfq.rfq_number if rfq else None,
        "rfq_id": po.rfq_id,
        "quote_id": po.quote_id,
        "po_id": po.id,
        "po_number": po.po_number,
        "status": po.status,
        "vendor": {
            "vendor_id": po.vendor_id,
            "vendor_ref": ext.external_vendor_ref if ext else po.vendor_id,
            "vendor_source": "external" if ext else "nanjilbuilds",
            "name": v.name if v else "Supplier",
        },
        "subtotal_paise": int(po.subtotal_paise),
        "tax_paise": int(po.tax_paise),
        "delivery_paise": int(po.delivery_paise),
        "total_paise": int(po.total_paise),
        "total_inr": f"₹{po.total_paise / 100:,.2f}",
        "delivery_address": po.delivery_address,
        "expected_delivery_date": po.expected_delivery_date.isoformat() if getattr(po, "expected_delivery_date", None) else None,
        "pdf_url": po.pdf_url or f"/api/v1/procurement/purchase-orders/{po.id}/pdf",
        "items": [
            {
                "material_id": getattr(it, "material_id", None),
                "material_name": it.material_name,
                "quantity": int(it.quantity),
                "unit": it.unit,
                "unit_price_paise": int(it.unit_price_paise),
                "tax_rate_bps": int(it.tax_rate_bps),
                "total_paise": int(it.total_paise),
                "brand_id": getattr(it, "brand_id", None),
                "product_id": getattr(it, "product_id", None),
                "product_variant_id": getattr(it, "product_variant_id", None),
                "orderable_variant_id": getattr(it, "orderable_variant_id", None),
                "selected_product_label": getattr(it, "selected_product_label", None),
                "selected_variant_label": getattr(it, "selected_variant_label", None),
            }
            for it in po_items
        ],
    }
    if extra_data:
        payload.update(extra_data)
    return payload


def _attempt_delivery(db: Session, delivery: WebhookDelivery, endpoint: WebhookEndpoint) -> WebhookDelivery:
    now = datetime.now(timezone.utc)
    ts = int(now.timestamp())
    body_bytes = delivery.payload_json.encode("utf-8")
    try:
        secret = decrypt_webhook_secret(endpoint.signing_secret_encrypted)
        sig = sign_webhook_payload(secret, ts, body_bytes)
        headers = {
            "Content-Type": "application/json",
            "X-Nanjil-Timestamp": str(ts),
            "X-Nanjil-Signature": sig,
            "X-Nanjil-Event": delivery.event_type,
            "X-Nanjil-Event-Id": delivery.event_id,
        }
        status_code, resp_excerpt = http_post_transport(endpoint.url, body_bytes, headers, 5.0)
        delivery.attempt_count = int(delivery.attempt_count or 0) + 1
        delivery.last_http_status = status_code
        if 200 <= status_code < 300:
            delivery.status = "delivered"
            delivery.delivered_at = now
            delivery.next_retry_at = None
            delivery.last_error = None
            endpoint.last_verified_at = now
        else:
            delivery.last_error = f"HTTP {status_code}: {resp_excerpt[:300]}"
            idx = delivery.attempt_count - 1
            if idx < len(RETRY_DELAYS_SECONDS):
                delivery.status = "retrying"
                delivery.next_retry_at = now + timedelta(seconds=RETRY_DELAYS_SECONDS[idx])
            else:
                delivery.status = "failed"
                delivery.next_retry_at = None
    except Exception as exc:
        delivery.attempt_count = int(delivery.attempt_count or 0) + 1
        delivery.last_http_status = None
        delivery.last_error = str(exc)[:400]
        idx = delivery.attempt_count - 1
        if idx < len(RETRY_DELAYS_SECONDS):
            delivery.status = "retrying"
            delivery.next_retry_at = now + timedelta(seconds=RETRY_DELAYS_SECONDS[idx])
        else:
            delivery.status = "failed"
            delivery.next_retry_at = None
    db.commit()
    return delivery


def emit_integration_event_best_effort(
    db: Session,
    *,
    org_id: str,
    event_type: str,
    entity_type: str,
    entity_id: str,
    rfq: Optional[RFQ] = None,
    req_obj: Optional[Requirement] = None,
    quote: Optional[Quote] = None,
    po: Optional[PurchaseOrder] = None,
    extra_data: Optional[dict] = None,
) -> List[str]:
    """
    Create and attempt delivery for outbound webhooks AFTER primary commit.
    Never throws or rolls back caller transactions on downstream failures.
    """
    delivery_ids: List[str] = []
    try:
        integrations = (
            db.query(Integration)
            .filter(Integration.org_id == org_id, Integration.is_enabled == True)
            .all()
        )
        if not integrations:
            return []

        for intg in integrations:
            endpoints = (
                db.query(WebhookEndpoint)
                .filter(
                    WebhookEndpoint.integration_id == intg.id,
                    WebhookEndpoint.is_enabled == True,
                )
                .all()
            )
            for ep in endpoints:
                try:
                    subscribed = json.loads(ep.subscribed_events or "[]")
                except Exception:
                    subscribed = []
                if event_type != "webhook.test" and event_type not in subscribed:
                    continue

                evt_id = f"evt_{secrets.token_hex(12)}"
                body: Dict[str, Any] = {
                    "event": event_type,
                    "event_id": evt_id,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
                if event_type == "rfq.created" and rfq is not None:
                    body.update(_build_rfq_created_payload(db, rfq, req_obj))
                elif event_type == "quote.received" and rfq is not None and quote is not None:
                    body.update(_build_quote_received_payload(db, rfq, req_obj, quote))
                    win_mins = resolve_comparison_window_minutes(intg, rfq)
                    body["comparison_window_minutes"] = win_mins
                elif event_type in {"rfq.completed", "rfq.comparison_ready"} and rfq is not None:
                    comp = build_rfq_comparison_data(db, rfq)
                    body.update({
                        "builder_reference": req_obj.external_id if req_obj else None,
                        "nanjil_requirement_id": req_obj.requirement_code if req_obj else rfq.requirement_id,
                        "nanjil_rfq_id": rfq.rfq_number,
                        "rfq_id": rfq.id,
                        "revision": getattr(rfq, "revision", 1) or 1,
                        "comparison_window_minutes": resolve_comparison_window_minutes(intg, rfq),
                        "comparison": comp,
                    })
                elif event_type in {"purchase_order.created", "purchase_order.status_updated"} and po is not None:
                    body.update(_build_purchase_order_payload(db, po, rfq, req_obj, extra_data=extra_data))
                if extra_data and event_type not in {"purchase_order.created", "purchase_order.status_updated"}:
                    body.update(extra_data)

                deliv = WebhookDelivery(
                    webhook_endpoint_id=ep.id,
                    integration_id=intg.id,
                    org_id=org_id,
                    event_id=evt_id,
                    event_type=event_type,
                    entity_type=entity_type,
                    entity_id=entity_id,
                    payload_json=json.dumps(body),
                    attempt_count=0,
                    status="pending",
                )
                db.add(deliv)
                db.commit()
                db.refresh(deliv)
                _attempt_delivery(db, deliv, ep)
                delivery_ids.append(deliv.id)
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass
    return delivery_ids


def schedule_comparison_window_if_configured(
    db: Session, *, org_id: str, rfq: Optional[RFQ], start_now: bool = False
) -> List[dict]:
    """Enqueue the delayed comparison summary webhook (30-minute default, per-RFQ override).

    ``start_now`` advances an already-pending job when the RFQ closes early so an
    approved early close still delivers the summary immediately.
    """
    scheduled: List[dict] = []
    if not rfq:
        return scheduled
    try:
        integrations = (
            db.query(Integration)
            .filter(
                Integration.org_id == org_id,
                Integration.is_enabled == True,
            )
            .all()
        )
        now = datetime.now(timezone.utc)
        for intg in integrations:
            existing = (
                db.query(WebhookScheduledJob)
                .filter(
                    WebhookScheduledJob.integration_id == intg.id,
                    WebhookScheduledJob.rfq_id == rfq.id,
                    WebhookScheduledJob.event_type == "rfq.comparison_ready",
                    WebhookScheduledJob.status.in_(["pending", "dispatched"]),
                )
                .first()
            )
            if existing:
                if existing.status == "pending" and start_now:
                    existing.scheduled_for = now
                    db.commit()
                    db.refresh(existing)
                scheduled.append({"job_id": existing.id, "scheduled_for": existing.scheduled_for.isoformat(), "status": existing.status})
                continue
            win = resolve_comparison_window_minutes(intg, rfq)
            if win <= 0:
                continue
            due_at = now + timedelta(minutes=win)
            job = WebhookScheduledJob(
                org_id=org_id,
                integration_id=intg.id,
                rfq_id=rfq.id,
                event_type="rfq.comparison_ready",
                scheduled_for=due_at,
                status="pending",
            )
            db.add(job)
            db.commit()
            db.refresh(job)
            scheduled.append({"job_id": job.id, "scheduled_for": due_at.isoformat(), "status": "pending"})
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass
    return scheduled


def dispatch_due_comparison_jobs(
    db: Session,
    *,
    org_id: Optional[str] = None,
    force: bool = False,
) -> List[dict]:
    """Dispatch pending scheduled comparison summary jobs whose scheduled_for <= now (or all pending if force=True)."""
    now = datetime.now(timezone.utc)
    q = db.query(WebhookScheduledJob).filter(WebhookScheduledJob.status == "pending")
    if org_id:
        q = q.filter(WebhookScheduledJob.org_id == org_id)
    if not force:
        q = q.filter(WebhookScheduledJob.scheduled_for <= now)
    jobs = q.order_by(WebhookScheduledJob.scheduled_for.asc()).all()
    dispatched: List[dict] = []
    for job in jobs:
        rfq = db.query(RFQ).filter(RFQ.id == job.rfq_id).first()
        req_obj = db.query(Requirement).filter(Requirement.id == rfq.requirement_id).first() if rfq else None
        deliv_ids = []
        if rfq is not None:
            deliv_ids = emit_integration_event_best_effort(
                db,
                org_id=job.org_id,
                event_type=job.event_type,
                entity_type="rfq",
                entity_id=rfq.id,
                rfq=rfq,
                req_obj=req_obj,
                extra_data={"scheduled_job_id": job.id, "scheduled_for": job.scheduled_for.isoformat() if job.scheduled_for else None},
            )
        job.status = "dispatched"
        job.dispatched_at = now
        job.delivery_ids_json = json.dumps(deliv_ids)
        db.commit()
        dispatched.append({"job_id": job.id, "rfq_id": job.rfq_id, "delivery_ids": deliv_ids, "dispatched_at": now.isoformat()})
    return dispatched
