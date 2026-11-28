from typing import Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, Query, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import or_

from packages.db.session import get_db
from packages.db.models import Vendor, VendorCategoryMapping, VendorVerification, User
from apps.api.src.core.security import get_current_user, log_audit_event

router = APIRouter(prefix="/vendors", tags=["Vendor Directory"])

class VendorClaimRequest(BaseModel):
    contact_person: str
    phone: str
    email: Optional[str] = None
    whatsapp_opt_in: bool = True

class VendorVerificationRequest(BaseModel):
    document_type: str # gst_cert, trade_license, electricity_bill
    document_url: str
    notes: Optional[str] = None

@router.get("")
def list_vendors(
    q: Optional[str] = Query(None, description="Search by vendor name, address, or products"),
    town: Optional[str] = Query(None, description="Filter by normalized town (e.g. Nagercoil, Thuckalay, Marthandam)"),
    category: Optional[str] = Query(None, description="Filter by category name"),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """Search and browse the 272 canonical construction vendor records"""
    query = db.query(Vendor)

    if q:
        search_pattern = f"%{q.strip()}%"
        query = query.filter(or_(
            Vendor.name.ilike(search_pattern),
            Vendor.address.ilike(search_pattern),
            Vendor.products_summary.ilike(search_pattern)
        ))
    if town:
        query = query.filter(Vendor.town.ilike(f"%{town.strip()}%"))
    if category:
        query = query.join(VendorCategoryMapping).filter(VendorCategoryMapping.category_name.ilike(f"%{category.strip()}%"))

    total = query.count()
    vendors = query.order_by(Vendor.id).offset((page - 1) * limit).limit(limit).all()

    return {
        "total": total,
        "page": page,
        "limit": limit,
        "pages": (total + limit - 1) // limit,
        "items": [
            {
                "id": v.id,
                "name": v.name,
                "phone": v.phone if v.is_verified else v.phone[:4] + "******", # Privacy gating for unverified
                "contact_person": v.contact_person,
                "address": v.address,
                "town": v.town,
                "pincode": v.pincode,
                "district": v.district,
                "products_summary": v.products_summary,
                "is_verified": v.is_verified,
                "verification_status": v.verification_status,
                "whatsapp_opt_in": v.whatsapp_opt_in
            } for v in vendors
        ]
    }

@router.get("/{vendor_id}")
def get_vendor_detail(vendor_id: str, db: Session = Depends(get_db)):
    v = db.query(Vendor).filter(Vendor.id == vendor_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")
    cats = db.query(VendorCategoryMapping).filter(VendorCategoryMapping.vendor_id == v.id).all()
    return {
        "id": v.id,
        "name": v.name,
        "phone": v.phone,
        "contact_person": v.contact_person,
        "address": v.address,
        "town": v.town,
        "pincode": v.pincode,
        "district": v.district,
        "state": v.state,
        "products_summary": v.products_summary,
        "source_url": v.source_url,
        "is_verified": v.is_verified,
        "verification_status": v.verification_status,
        "whatsapp_opt_in": v.whatsapp_opt_in,
        "categories": [{"category": c.category_name, "subcategory": c.subcategory_name} for c in cats]
    }

@router.post("/{vendor_id}/claim")
def claim_vendor(vendor_id: str, req: VendorClaimRequest, db: Session = Depends(get_db)):
    """Allow a vendor to claim their directory profile and record explicit communication consent"""
    v = db.query(Vendor).filter(Vendor.id == vendor_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")

    v.contact_person = req.contact_person
    v.phone = req.phone
    v.whatsapp_opt_in = req.whatsapp_opt_in
    v.verification_status = "pending"
    db.commit()

    log_audit_event(db, "VENDOR_CLAIM_SUBMITTED", "vendor", v.id, details=req.model_dump())
    return {
        "status": "success",
        "message": "Vendor claim submitted for administrative verification.",
        "vendor_id": v.id,
        "verification_status": v.verification_status,
        "whatsapp_opt_in": v.whatsapp_opt_in
    }

@router.post("/{vendor_id}/verification")
def submit_verification(
    vendor_id: str,
    req: VendorVerificationRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    v = db.query(Vendor).filter(Vendor.id == vendor_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")

    verif = VendorVerification(
        vendor_id=v.id,
        status="pending",
        document_type=req.document_type,
        document_url=req.document_url,
        reviewer_notes=req.notes
    )
    v.verification_status = "pending"
    db.add(verif)
    db.commit()

    log_audit_event(db, "VENDOR_VERIFICATION_DOC_SUBMITTED", "vendor", v.id, user=user)
    return {"status": "success", "verification_id": verif.id}

class VendorUpdateRequest(BaseModel):
    name: Optional[str] = None
    contact_person: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    town: Optional[str] = None
    pincode: Optional[str] = None
    products_summary: Optional[str] = None
    whatsapp_opt_in: Optional[bool] = None

@router.put("/{vendor_id}")
def update_vendor(
    vendor_id: str,
    req: VendorUpdateRequest,
    db: Session = Depends(get_db)
):
    """Allow vendor or admin to manage store listing, contact details, and catalog products"""
    v = db.query(Vendor).filter(Vendor.id == vendor_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")

    if req.name is not None and req.name.strip():
        v.name = req.name.strip()
    if req.contact_person is not None:
        v.contact_person = req.contact_person.strip()
    if req.phone is not None:
        v.phone = req.phone.strip()
    if req.address is not None:
        v.address = req.address.strip()
    if req.town is not None:
        v.town = req.town.strip()
    if req.pincode is not None:
        v.pincode = req.pincode.strip()
    if req.products_summary is not None:
        v.products_summary = req.products_summary.strip()
    if req.whatsapp_opt_in is not None:
        v.whatsapp_opt_in = req.whatsapp_opt_in

    db.commit()
    db.refresh(v)
    return {
        "status": "success",
        "message": "Vendor profile updated successfully",
        "vendor": {
            "id": v.id,
            "name": v.name,
            "contact_person": v.contact_person,
            "phone": v.phone,
            "address": v.address,
            "town": v.town,
            "pincode": v.pincode,
            "products_summary": v.products_summary,
            "whatsapp_opt_in": v.whatsapp_opt_in,
            "is_verified": v.is_verified
        }
    }
