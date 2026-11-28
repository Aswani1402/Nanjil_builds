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

class AddMaterialRequest(BaseModel):
    name: str
    category_id: str
    subcategory_id: Optional[str] = None
    unit: str = "Unit"
    spec: Optional[str] = None

@router.get("/vendors")
def list_admin_vendors(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    user = Depends(require_roles("admin")),
    db: Session = Depends(get_db)
):
    total = db.query(Vendor).count()
    vendors = db.query(Vendor).order_by(Vendor.name).offset((page - 1) * limit).limit(limit).all()
    return {
        "total": total,
        "page": page,
        "limit": limit,
        "vendors": [
            {
                "id": v.id,
                "name": v.name,
                "town": v.town,
                "phone": v.phone,
                "contact_person": v.contact_person,
                "is_verified": v.is_verified,
                "verification_status": v.verification_status
            } for v in vendors
        ]
    }

@router.post("/vendors/{vendor_id}/toggle-verify")
def toggle_vendor_verification(
    vendor_id: str,
    user = Depends(require_roles("admin")),
    db: Session = Depends(get_db)
):
    vendor = db.query(Vendor).filter(Vendor.id == vendor_id).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")
    vendor.is_verified = not vendor.is_verified
    vendor.verification_status = "verified" if vendor.is_verified else "pending"
    db.commit()
    log_audit_event(db, "VENDOR_STATUS_TOGGLED", "vendor", vendor.id, user=user, details={"is_verified": vendor.is_verified})
    return {"id": vendor.id, "name": vendor.name, "is_verified": vendor.is_verified, "verification_status": vendor.verification_status}

@router.post("/materials")
def add_admin_material(
    req: AddMaterialRequest,
    user = Depends(require_roles("admin")),
    db: Session = Depends(get_db)
):
    cat = db.query(Category).filter(Category.id == req.category_id).first()
    if not cat:
        raise HTTPException(status_code=400, detail="Invalid Category ID")
    
    subcat_id = req.subcategory_id
    if not subcat_id:
        subcat = db.query(Subcategory).filter(Subcategory.category_id == cat.id).first()
        subcat_id = subcat.id if subcat else None
    
    if not subcat_id:
        raise HTTPException(status_code=400, detail="Category has no subcategories. Please create a subcategory first.")

    mat = Material(
        category_id=cat.id,
        subcategory_id=subcat_id,
        name=req.name.strip(),
        spec=req.spec.strip() if req.spec else None,
        unit=req.unit.strip() or "Unit"
    )
    db.add(mat)
    db.commit()
    db.refresh(mat)
    log_audit_event(db, "MATERIAL_CREATED", "material", mat.id, user=user)
    return {"id": mat.id, "name": mat.name, "category_id": mat.category_id, "subcategory_id": mat.subcategory_id, "unit": mat.unit}

@router.get("/builders")
def list_admin_builders(
    user = Depends(require_roles("admin")),
    db: Session = Depends(get_db)
):
    from packages.db.models import Project, Requirement
    builders = db.query(User).filter(User.role.in_(["builder", "buyer"])).all()
    results = []
    for b in builders:
        p_count = db.query(Project).filter(Project.org_id == b.org_id).count()
        r_count = db.query(Requirement).filter(Requirement.org_id == b.org_id).count()
        results.append({
            "id": b.id,
            "full_name": b.full_name,
            "email": b.email,
            "phone": b.phone,
            "role": b.role,
            "projects_count": p_count,
            "requirements_count": r_count
        })
    return results
