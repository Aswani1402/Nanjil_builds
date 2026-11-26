from typing import Optional, List
from datetime import date, datetime
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import or_

from packages.db.session import get_db
from packages.db.models import (
    Requirement, RequirementLineItem, RFQ, RFQVendorInvitation,
    Quote, QuoteLineItem, PurchaseOrder, PurchaseOrderItem,
    Vendor, VendorCategoryMapping, Project, User
)
from apps.api.src.core.security import get_current_user, require_roles, log_audit_event

router = APIRouter(prefix="/procurement", tags=["Procurement & Commercial Workflow"])

# --- Schemas ---

class RequirementLineItemSchema(BaseModel):
    material_id: Optional[str] = None
    material_name: str
    subcategory_name: str
    quantity: int
    unit: str = "Unit"
    target_price_paise: Optional[int] = None
    spec_notes: Optional[str] = None

class CreateRequirementRequest(BaseModel):
    project_id: str
    title: str
    delivery_address: str
    delivery_date: Optional[date] = None
    items: List[RequirementLineItemSchema]

class CreateRFQRequest(BaseModel):
    requirement_id: str
    submission_deadline: Optional[date] = None
    vendor_ids: Optional[List[str]] = None # If None, auto-match by subcategory

class QuoteLineItemSchema(BaseModel):
    requirement_line_item_id: Optional[str] = None
    material_name: str
    quantity: int
    unit: str
    unit_price_paise: int
    tax_rate_bps: int = 0 # Configurable basis points: 0, 500, 1200, 1800, 2800 etc.
    tax_source: Optional[str] = "vendor_declared"
    tax_notes: Optional[str] = None

class SubmitQuoteRequest(BaseModel):
    rfq_id: str
    vendor_id: str
    valid_until: Optional[date] = None
    payment_terms: Optional[str] = "30 days net"
    delivery_paise: int = 0
    notes: Optional[str] = None
    items: List[QuoteLineItemSchema]

class AwardQuoteRequest(BaseModel):
    notes: Optional[str] = None

class UpdatePOStatusRequest(BaseModel):
    status: str # acknowledged, part_delivered, delivered, cancelled
    notes: Optional[str] = None

# --- Requirements Endpoints ---

@router.post("/requirements")
def create_requirement(
    req: CreateRequirementRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    project = db.query(Project).filter(Project.id == req.project_id, Project.org_id == user.org_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    new_req = Requirement(
        org_id=user.org_id,
        project_id=req.project_id,
        title=req.title,
        source="portal",
        status="submitted",
        delivery_address=req.delivery_address,
        delivery_date=req.delivery_date,
        created_by=user.id
    )
    db.add(new_req)
    db.flush()

    for item in req.items:
        rli = RequirementLineItem(
            requirement_id=new_req.id,
            material_id=item.material_id,
            material_name=item.material_name,
            subcategory_name=item.subcategory_name,
            quantity=item.quantity,
            unit=item.unit,
            target_price_paise=item.target_price_paise,
            spec_notes=item.spec_notes
        )
        db.add(rli)

    db.commit()
    log_audit_event(db, "REQUIREMENT_CREATED", "requirement", new_req.id, user=user)

    return {"status": "success", "requirement_id": new_req.id}

@router.get("/requirements")
def list_requirements(
    project_id: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Requirement).filter(Requirement.org_id == user.org_id)
    if project_id:
        query = query.filter(Requirement.project_id == project_id)
    reqs = query.order_by(Requirement.created_at.desc()).all()
    
    results = []
    for r in reqs:
        items_count = db.query(RequirementLineItem).filter(RequirementLineItem.requirement_id == r.id).count()
        results.append({
            "id": r.id,
            "project_id": r.project_id,
            "title": r.title,
            "source": r.source,
            "status": r.status,
            "items_count": items_count,
            "delivery_date": r.delivery_date.isoformat() if r.delivery_date else None,
            "created_at": r.created_at.isoformat()
        })
    return results

@router.get("/requirements/{requirement_id}")
def get_requirement_detail(requirement_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = db.query(Requirement).filter(Requirement.id == requirement_id, Requirement.org_id == user.org_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Requirement not found")
    items = db.query(RequirementLineItem).filter(RequirementLineItem.requirement_id == r.id).all()
    return {
        "id": r.id,
        "title": r.title,
        "status": r.status,
        "delivery_address": r.delivery_address,
        "delivery_date": r.delivery_date.isoformat() if r.delivery_date else None,
        "items": [
            {
                "id": it.id,
                "material_name": it.material_name,
                "subcategory_name": it.subcategory_name,
                "quantity": it.quantity,
                "unit": it.unit,
                "target_price_paise": it.target_price_paise,
                "spec_notes": it.spec_notes
            } for it in items
        ]
    }

# --- RFQ & Supplier Matching Endpoints ---

@router.post("/rfqs")
def create_rfq(
    req: CreateRFQRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    requirement = db.query(Requirement).filter(Requirement.id == req.requirement_id, Requirement.org_id == user.org_id).first()
    if not requirement:
        raise HTTPException(status_code=404, detail="Requirement not found")

    # Generate sequential RFQ number
    rfq_count = db.query(RFQ).count() + 1
    rfq_number = f"RFQ-NGL-{datetime.now().year}-{rfq_count:04d}"

    new_rfq = RFQ(
        org_id=user.org_id,
        requirement_id=requirement.id,
        rfq_number=rfq_number,
        status="open",
        submission_deadline=req.submission_deadline
    )
    db.add(new_rfq)
    db.flush()

    invited_vendor_ids = set(req.vendor_ids or [])

    # If no explicit vendors passed, run matching algorithm against requirement subcategories
    if not invited_vendor_ids:
        r_items = db.query(RequirementLineItem).filter(RequirementLineItem.requirement_id == requirement.id).all()
        subcat_names = {it.subcategory_name for it in r_items}
        matched_mappings = db.query(VendorCategoryMapping).filter(VendorCategoryMapping.subcategory_name.in_(subcat_names)).all()
        for m in matched_mappings:
            invited_vendor_ids.add(m.vendor_id)

    for vid in invited_vendor_ids:
        inv = RFQVendorInvitation(
            rfq_id=new_rfq.id,
            vendor_id=vid,
            status="invited"
        )
        db.add(inv)

    requirement.status = "rfq_created"
    db.commit()

    log_audit_event(db, "RFQ_CREATED", "rfq", new_rfq.id, user=user, details={"invited_vendors_count": len(invited_vendor_ids)})

    return {
        "status": "success",
        "rfq_id": new_rfq.id,
        "rfq_number": new_rfq.rfq_number,
        "invited_vendors_count": len(invited_vendor_ids)
    }

@router.get("/rfqs")
def list_rfqs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role == "vendor":
        vnd = db.query(Vendor).filter(Vendor.org_id == user.org_id).first()
        if vnd:
            invs = db.query(RFQVendorInvitation).filter(RFQVendorInvitation.vendor_id == vnd.id).all()
            rfq_ids = [inv.rfq_id for inv in invs]
            rfqs = db.query(RFQ).filter(RFQ.id.in_(rfq_ids)).order_by(RFQ.created_at.desc()).all()
        else:
            rfqs = db.query(RFQ).order_by(RFQ.created_at.desc()).limit(10).all()
    else:
        rfqs = db.query(RFQ).filter(RFQ.org_id == user.org_id).order_by(RFQ.created_at.desc()).all()
    results = []
    for rfq in rfqs:
        invites_count = db.query(RFQVendorInvitation).filter(RFQVendorInvitation.rfq_id == rfq.id).count()
        quotes_count = db.query(Quote).filter(Quote.rfq_id == rfq.id).count()
        results.append({
            "id": rfq.id,
            "rfq_number": rfq.rfq_number,
            "requirement_id": rfq.requirement_id,
            "status": rfq.status,
            "invites_count": invites_count,
            "quotes_count": quotes_count,
            "submission_deadline": rfq.submission_deadline.isoformat() if rfq.submission_deadline else None,
            "created_at": rfq.created_at.isoformat()
        })
    return results

# --- Quotes & Deterministic Comparison Matrix ---

@router.post("/quotes")
def submit_quote(req: SubmitQuoteRequest, db: Session = Depends(get_db)):
    """Vendor submits structured quote with deterministic integer paise calculations"""
    rfq = db.query(RFQ).filter(RFQ.id == req.rfq_id).first()
    if not rfq:
        raise HTTPException(status_code=404, detail="RFQ not found")

    vendor = db.query(Vendor).filter(Vendor.id == req.vendor_id).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")

    # Generate Quote Number
    q_count = db.query(Quote).count() + 1
    quote_number = f"QTE-NGL-{datetime.now().year}-{q_count:04d}"

    # Calculate line totals with integer basis points
    calc_subtotal_paise = 0
    calc_tax_paise = 0
    line_objects = []

    for item in req.items:
        line_subtotal = item.quantity * item.unit_price_paise
        # tax_rate_bps 1800 = 18.00% -> (line_subtotal * 1800) // 10000
        line_tax = (line_subtotal * item.tax_rate_bps) // 10000
        line_total = line_subtotal + line_tax

        calc_subtotal_paise += line_subtotal
        calc_tax_paise += line_tax

        qli = QuoteLineItem(
            material_name=item.material_name,
            requirement_line_item_id=item.requirement_line_item_id,
            quantity=item.quantity,
            unit=item.unit,
            unit_price_paise=item.unit_price_paise,
            tax_rate_bps=item.tax_rate_bps,
            tax_basis_paise=line_subtotal,
            tax_source=item.tax_source or "vendor_declared",
            tax_notes=item.tax_notes,
            tax_paise=line_tax,
            total_paise=line_total
        )
        line_objects.append(qli)

    total_paise = calc_subtotal_paise + calc_tax_paise + req.delivery_paise

    new_quote = Quote(
        rfq_id=rfq.id,
        vendor_id=vendor.id,
        quote_number=quote_number,
        status="submitted",
        subtotal_paise=calc_subtotal_paise,
        tax_paise=calc_tax_paise,
        delivery_paise=req.delivery_paise,
        total_paise=total_paise,
        valid_until=req.valid_until,
        payment_terms=req.payment_terms,
        notes=req.notes
    )
    db.add(new_quote)
    db.flush()

    for l in line_objects:
        l.quote_id = new_quote.id
        db.add(l)

    # Update invitation status if exists
    inv = db.query(RFQVendorInvitation).filter(RFQVendorInvitation.rfq_id == rfq.id, RFQVendorInvitation.vendor_id == vendor.id).first()
    if inv:
        inv.status = "quoted"

    rfq.requirement.status = "quoted"
    db.commit()

    log_audit_event(db, "QUOTE_SUBMITTED", "quote", new_quote.id, org_id=rfq.org_id, details={"total_paise": total_paise})

    return {
        "status": "success",
        "quote_id": new_quote.id,
        "quote_number": new_quote.quote_number,
        "total_paise": total_paise,
        "total_inr": f"₹{total_paise / 100:,.2f}"
    }

@router.get("/quotes/compare/{rfq_id}")
def compare_quotes(rfq_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Side-by-side deterministic comparison matrix for builder decision-making"""
    rfq = db.query(RFQ).filter(RFQ.id == rfq_id, RFQ.org_id == user.org_id).first()
    if not rfq:
        raise HTTPException(status_code=404, detail="RFQ not found")

    quotes = db.query(Quote).filter(Quote.rfq_id == rfq.id).all()
    if not quotes:
        return {"rfq_id": rfq.id, "quotes_count": 0, "comparison_matrix": [], "recommendation": None}

    req_items = db.query(RequirementLineItem).filter(RequirementLineItem.requirement_id == rfq.requirement_id).all()

    quote_summaries = []
    for q in quotes:
        v = db.query(Vendor).filter(Vendor.id == q.vendor_id).first()
        lines = db.query(QuoteLineItem).filter(QuoteLineItem.quote_id == q.id).all()
        quote_summaries.append({
            "quote_id": q.id,
            "quote_number": q.quote_number,
            "vendor_name": v.name if v else "Unknown",
            "vendor_town": v.town if v else "",
            "is_verified": v.is_verified if v else False,
            "subtotal_paise": q.subtotal_paise,
            "tax_paise": q.tax_paise,
            "delivery_paise": q.delivery_paise,
            "total_paise": q.total_paise,
            "total_inr": f"₹{q.total_paise / 100:,.2f}",
            "payment_terms": q.payment_terms,
            "line_items": {
                li.material_name: {
                    "unit_price_paise": li.unit_price_paise,
                    "unit_price_inr": f"₹{li.unit_price_paise / 100:,.2f}",
                    "tax_rate_percent": li.tax_rate_bps / 100.0,
                    "total_paise": li.total_paise
                } for li in lines
            }
        })

    # Sort deterministically by lowest total_paise
    quote_summaries.sort(key=lambda x: x["total_paise"])
    best_quote = quote_summaries[0]

    return {
        "rfq_id": rfq.id,
        "rfq_number": rfq.rfq_number,
        "quotes_count": len(quotes),
        "suppliers_quoted": [q["vendor_name"] for q in quote_summaries],
        "comparison_matrix": quote_summaries,
        "recommendation": {
            "recommended_quote_id": best_quote["quote_id"],
            "vendor_name": best_quote["vendor_name"],
            "lowest_total_inr": best_quote["total_inr"],
            "reason": "Lowest landed commercial price based on vendor-declared tax rates and local delivery."
        }
    }

# --- Awards & Purchase Orders Endpoints ---

@router.post("/quotes/{quote_id}/award")
def award_quote_and_create_po(
    quote_id: str,
    req: AwardQuoteRequest,
    user: User = Depends(require_roles("approver", "admin")),
    db: Session = Depends(get_db)
):
    """
    Award a quotation and generate an immutable Purchase Order.
    Gated strictly to users with approver or admin roles.
    """
    quote = db.query(Quote).filter(Quote.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quote not found")

    rfq = db.query(RFQ).filter(RFQ.id == quote.rfq_id, RFQ.org_id == user.org_id).first()
    if not rfq:
        raise HTTPException(status_code=404, detail="RFQ not found or not owned by user organization")

    requirement = db.query(Requirement).filter(Requirement.id == rfq.requirement_id).first()
    project = db.query(Project).filter(Project.id == requirement.project_id).first()

    # Generate sequential PO Number
    po_count = db.query(PurchaseOrder).count() + 1
    po_number = f"PO-NGL-{datetime.now().year}-{po_count:04d}"

    new_po = PurchaseOrder(
        org_id=user.org_id,
        project_id=project.id,
        rfq_id=rfq.id,
        quote_id=quote.id,
        vendor_id=quote.vendor_id,
        po_number=po_number,
        status="issued",
        subtotal_paise=quote.subtotal_paise,
        tax_paise=quote.tax_paise,
        delivery_paise=quote.delivery_paise,
        total_paise=quote.total_paise,
        delivery_date=requirement.delivery_date,
        delivery_address=requirement.delivery_address,
        payment_terms=quote.payment_terms,
        notes=req.notes or quote.notes,
        created_by=user.id
    )
    db.add(new_po)
    db.flush()

    # Copy line items to PO items
    quote_items = db.query(QuoteLineItem).filter(QuoteLineItem.quote_id == quote.id).all()
    for qi in quote_items:
        poi = PurchaseOrderItem(
            purchase_order_id=new_po.id,
            quote_line_item_id=qi.id,
            material_name=qi.material_name,
            quantity=qi.quantity,
            unit=qi.unit,
            unit_price_paise=qi.unit_price_paise,
            tax_rate_bps=qi.tax_rate_bps,
            tax_basis_paise=qi.tax_basis_paise,
            tax_source=qi.tax_source,
            tax_notes=qi.tax_notes,
            tax_paise=qi.tax_paise,
            total_paise=qi.total_paise
        )
        db.add(poi)

    quote.status = "awarded"
    rfq.status = "awarded"
    requirement.status = "awarded"

    db.commit()

    log_audit_event(db, "QUOTE_AWARDED_PO_ISSUED", "purchase_order", new_po.id, user=user, details={"po_number": po_number, "total_paise": new_po.total_paise})

    return {
        "status": "success",
        "po_id": new_po.id,
        "po_number": new_po.po_number,
        "vendor_id": new_po.vendor_id,
        "total_paise": new_po.total_paise,
        "total_inr": f"₹{new_po.total_paise / 100:,.2f}"
    }

@router.get("/purchase-orders")
def list_purchase_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    pos = db.query(PurchaseOrder).filter(PurchaseOrder.org_id == user.org_id).order_by(PurchaseOrder.created_at.desc()).all()
    results = []
    for po in pos:
        v = db.query(Vendor).filter(Vendor.id == po.vendor_id).first()
        results.append({
            "id": po.id,
            "po_number": po.po_number,
            "vendor_name": v.name if v else "Unknown",
            "status": po.status,
            "total_paise": po.total_paise,
            "total_inr": f"₹{po.total_paise / 100:,.2f}",
            "delivery_address": po.delivery_address,
            "created_at": po.created_at.isoformat()
        })
    return results

@router.get("/purchase-orders/{po_id}")
def get_po_detail(po_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    po = db.query(PurchaseOrder).filter(PurchaseOrder.id == po_id, PurchaseOrder.org_id == user.org_id).first()
    if not po:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    v = db.query(Vendor).filter(Vendor.id == po.vendor_id).first()
    items = db.query(PurchaseOrderItem).filter(PurchaseOrderItem.purchase_order_id == po.id).all()

    return {
        "id": po.id,
        "po_number": po.po_number,
        "vendor": {
            "id": v.id if v else "",
            "name": v.name if v else "Unknown",
            "phone": v.phone if v else "",
            "address": v.address if v else ""
        },
        "status": po.status,
        "subtotal_paise": po.subtotal_paise,
        "tax_paise": po.tax_paise,
        "delivery_paise": po.delivery_paise,
        "total_paise": po.total_paise,
        "total_inr": f"₹{po.total_paise / 100:,.2f}",
        "delivery_address": po.delivery_address,
        "payment_terms": po.payment_terms,
        "items": [
            {
                "material_name": it.material_name,
                "quantity": it.quantity,
                "unit": it.unit,
                "unit_price_inr": f"₹{it.unit_price_paise / 100:,.2f}",
                "tax_rate": f"{it.tax_rate_bps / 100.0}%",
                "total_inr": f"₹{it.total_paise / 100:,.2f}"
            } for it in items
        ]
    }

@router.patch("/purchase-orders/{po_id}/status")
def update_po_status(
    po_id: str,
    req: UpdatePOStatusRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    po = db.query(PurchaseOrder).filter(PurchaseOrder.id == po_id, PurchaseOrder.org_id == user.org_id).first()
    if not po:
        raise HTTPException(status_code=404, detail="Purchase order not found")

    allowed_statuses = ["acknowledged", "part_delivered", "delivered", "cancelled"]
    if req.status not in allowed_statuses:
        raise HTTPException(status_code=400, detail=f"Invalid status. Must be one of: {allowed_statuses}")

    po.status = req.status
    db.commit()

    log_audit_event(db, "PO_STATUS_UPDATED", "purchase_order", po.id, user=user, details={"new_status": req.status, "notes": req.notes})

    return {"status": "success", "po_number": po.po_number, "new_status": po.status}
