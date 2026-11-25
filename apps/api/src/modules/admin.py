from typing import Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from packages.db.session import get_db
from packages.db.models import (
    Material, Category, Subcategory, Vendor, VendorVerification,
    RFQ, Quote, PurchaseOrder, AuditLog, Organization, User
)
from apps.api.src.core.security import require_roles, log_audit_event

router = APIRouter(prefix="/admin", tags=["Platform Administration & Metrics"])

class VerificationReviewRequest(BaseModel):
    decision: str # approve, reject
    notes: Optional[str] = None

@router.get("/overview")
def get_admin_overview(user = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    """System-wide operational metrics and launch stats"""
    total_materials = db.query(Material).count()
    total_categories = db.query(Category).count()
    total_subcategories = db.query(Subcategory).count()
    total_vendors = db.query(Vendor).count()
    verified_vendors = db.query(Vendor).filter(Vendor.is_verified == True).count()
    pending_verifications = db.query(VendorVerification).filter(VendorVerification.status == "pending").count()
    total_rfqs = db.query(RFQ).count()
    total_quotes = db.query(Quote).count()
    total_pos = db.query(PurchaseOrder).count()

    return {
        "catalogue": {
            "categories": total_categories,
            "subcategories": total_subcategories,
            "materials": total_materials
        },
        "vendors": {
            "total_directory_records": total_vendors,
            "verified_records": verified_vendors,
            "pending_claims": pending_verifications
        },
        "procurement": {
            "rfqs": total_rfqs,
            "quotes": total_quotes,
            "purchase_orders": total_pos
        }
    }

@router.get("/verifications")
def list_pending_verifications(user = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    verifs = db.query(VendorVerification).order_by(VendorVerification.created_at.desc()).all()
    results = []
    for v in verifs:
        vendor = db.query(Vendor).filter(Vendor.id == v.vendor_id).first()
        results.append({
            "id": v.id,
            "vendor_id": v.vendor_id,
            "vendor_name": vendor.name if vendor else "Unknown",
            "status": v.status,
            "document_type": v.document_type,
            "document_url": v.document_url,
            "reviewer_notes": v.reviewer_notes,
            "created_at": v.created_at.isoformat()
        })
    return results

@router.post("/verifications/{verification_id}/review")
def review_verification(
    verification_id: str,
    req: VerificationReviewRequest,
    user = Depends(require_roles("admin")),
    db: Session = Depends(get_db)
):
    v = db.query(VendorVerification).filter(VendorVerification.id == verification_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Verification request not found")

    vendor = db.query(Vendor).filter(Vendor.id == v.vendor_id).first()

    if req.decision == "approve":
        v.status = "approved"
        v.reviewed_by = user.id
        v.reviewer_notes = req.notes
        if vendor:
            vendor.is_verified = True
            vendor.verification_status = "verified"
    elif req.decision == "reject":
        v.status = "rejected"
        v.reviewed_by = user.id
        v.reviewer_notes = req.notes
        if vendor:
            vendor.verification_status = "rejected"
    else:
        raise HTTPException(status_code=400, detail="Decision must be 'approve' or 'reject'")

    db.commit()
    log_audit_event(db, "VENDOR_VERIFICATION_REVIEWED", "vendor_verification", v.id, user=user, details={"decision": req.decision})

    return {"status": "success", "verification_id": v.id, "vendor_id": v.vendor_id, "new_status": v.status}

@router.get("/audit-logs")
def list_audit_logs(
    limit: int = Query(100, ge=1, le=500),
    user = Depends(require_roles("admin")),
    db: Session = Depends(get_db)
):
    """Inspect system audit trail"""
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
    return [
        {
            "id": l.id,
            "action": l.action,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "user_id": l.user_id,
            "org_id": l.org_id,
            "details": l.details,
            "created_at": l.created_at.isoformat()
        } for l in logs
    ]
