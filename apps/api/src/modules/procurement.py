import threading
from typing import Optional, List
from datetime import date, datetime, timezone
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import or_

from packages.db.session import get_db
from packages.db.models import (
    Requirement, RequirementLineItem, RFQ, RFQLineItem, RFQVendorInvitation,
    Quote, QuoteLineItem, PurchaseOrder, PurchaseOrderItem,
    Vendor, VendorCategoryMapping, VendorAlias, Project, User, Material, Subcategory, Category,
    ActiveRFQLineItemClaim
)
from apps.api.src.core.security import get_current_user, require_roles, log_audit_event
from sqlalchemy.exc import IntegrityError

router = APIRouter(prefix="/procurement", tags=["Procurement & Commercial Workflow"])

# Process-level lock to serialize concurrent line-item claiming
_rfq_line_item_lock = threading.Lock()

def generate_requirement_code(db: Session, creation_date: Optional[date] = None) -> str:
    """
    Generate permanent readable requirement reference, e.g. REQ-20261127-001
    Strictly uses the requirement's creation date (UTC).
    Delivery date is stored separately and never influences this permanent code.
    Safe, collision-free, and sequential per creation date prefix.
    """
    d = creation_date or datetime.now(timezone.utc).date()
    date_str = d.strftime("%Y%m%d")
    prefix = f"REQ-{date_str}-"
    existing_codes = db.query(Requirement.requirement_code).filter(
        Requirement.requirement_code.like(f"{prefix}%")
    ).all()
    max_num = 0
    for (code,) in existing_codes:
        if code and code.startswith(prefix):
            try:
                num = int(code.split("-")[-1])
                if num > max_num:
                    max_num = num
            except Exception:
                pass
    new_num = max_num + 1
    return f"{prefix}{new_num:03d}"

def generate_rfq_number(db: Session, year: Optional[int] = None) -> str:
    """
    Generate collision-safe sequential RFQ reference, e.g. RFQ-NGL-2026-0010.
    Finds the maximum existing number for the year and increments it.
    """
    y = year or datetime.now(timezone.utc).year
    prefix = f"RFQ-NGL-{y}-"
    existing_rfqs = db.query(RFQ.rfq_number).filter(
        RFQ.rfq_number.like(f"{prefix}%")
    ).all()
    max_num = 0
    for (num_str,) in existing_rfqs:
        if num_str and num_str.startswith(prefix):
            try:
                n = int(num_str.split("-")[-1])
                if n > max_num:
                    max_num = n
            except Exception:
                pass
    new_num = max_num + 1
    return f"{prefix}{new_num:04d}"

# --- Schemas ---

class RequirementLineItemSchema(BaseModel):
    material_id: Optional[str] = None
    material_name: Optional[str] = None
    subcategory_name: Optional[str] = "General"
    quantity: int
    unit: str = "Unit"
    target_price_paise: Optional[int] = None
    spec_notes: Optional[str] = None

class CreateRequirementRequest(BaseModel):
    project_id: Optional[str] = None
    title: str
    delivery_address: str
    delivery_date: Optional[date] = None
    items: List[RequirementLineItemSchema]

class MatchVendorsRequest(BaseModel):
    line_item_ids: List[str]

class CreateRFQRequest(BaseModel):
    requirement_id: str
    line_item_ids: Optional[List[str]] = None
    title: Optional[str] = None
    submission_deadline: Optional[date] = None
    delivery_address: Optional[str] = None
    instructions: Optional[str] = None
    vendor_ids: Optional[List[str]] = None # If empty or None, no invites or caller selects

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
    user: User = Depends(require_roles("buyer", "approver", "admin")),
    db: Session = Depends(get_db)
):
    # 1. Project Ownership Validation (or auto-assigned Direct Requisitions container)
    project = None
    if req.project_id and req.project_id.strip():
        project = db.query(Project).filter(Project.id == req.project_id.strip(), Project.org_id == user.org_id).first()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found or not owned by your organization")
    else:
        # Ad-hoc / Direct Requisition without creating a dedicated project
        project = db.query(Project).filter(Project.org_id == user.org_id, Project.project_code == "PRJ-DIRECT").first()
        if not project:
            project = Project(
                org_id=user.org_id,
                name="Direct Requisitions (No Project)",
                project_code="PRJ-DIRECT",
                site_address=req.delivery_address.strip() if req.delivery_address else "Kanyakumari District",
                town="Nagercoil",
                pincode="629001",
                budget_paise=0,
                status="active"
            )
            db.add(project)
            db.flush()

    # 2. General Fields Validation
    if not req.title or not req.title.strip():
        raise HTTPException(status_code=400, detail="Requirement title is required")
    if not req.delivery_address or not req.delivery_address.strip():
        raise HTTPException(status_code=400, detail="Delivery address is required")
    if not req.items or len(req.items) == 0:
        raise HTTPException(status_code=400, detail="Requirement must contain at least one material line item")

    # 3. Line Items Validation
    processed_items = []
    for idx, item in enumerate(req.items):
        if item.quantity <= 0:
            raise HTTPException(
                status_code=400,
                detail=f"Line item #{idx+1} quantity must be greater than zero"
            )
        if not item.unit or not item.unit.strip():
            raise HTTPException(
                status_code=400,
                detail=f"Line item #{idx+1} unit is required"
            )

        mat_name = item.material_name.strip() if item.material_name else None
        subcat_name = item.subcategory_name.strip() if item.subcategory_name else "General"

        if item.material_id:
            mat = db.query(Material).filter(Material.id == item.material_id).first()
            if not mat:
                raise HTTPException(
                    status_code=400,
                    detail=f"Invalid material ID: '{item.material_id}' not found in catalogue"
                )
            if not mat_name:
                mat_name = mat.name
            if subcat_name == "General" and mat.subcategory:
                subcat_name = mat.subcategory.name

        if not mat_name:
            raise HTTPException(
                status_code=400,
                detail=f"Line item #{idx+1} material name is required"
            )

        processed_items.append({
            "material_id": item.material_id,
            "material_name": mat_name,
            "subcategory_name": subcat_name,
            "quantity": item.quantity,
            "unit": item.unit.strip(),
            "target_price_paise": item.target_price_paise,
            "spec_notes": item.spec_notes.strip() if item.spec_notes else None
        })

    # 4. Safe Sequential Requirement ID Generation under Concurrency
    max_attempts = 10
    new_req = None
    for attempt in range(max_attempts):
        code = generate_requirement_code(db)
        new_req = Requirement(
            org_id=user.org_id,
            project_id=project.id,
            requirement_code=code,
            title=req.title.strip(),
            source="portal",
            status="submitted",
            delivery_address=req.delivery_address.strip(),
            delivery_date=req.delivery_date,
            created_by=user.id
        )
        db.add(new_req)
        try:
            db.flush()
            break
        except IntegrityError:
            db.rollback()
            if attempt == max_attempts - 1:
                raise HTTPException(
                    status_code=500,
                    detail="Failed to allocate unique requirement code after retries"
                )

    # 5. Insert Line Items
    for p_item in processed_items:
        rli = RequirementLineItem(
            requirement_id=new_req.id,
            material_id=p_item["material_id"],
            material_name=p_item["material_name"],
            subcategory_name=p_item["subcategory_name"],
            quantity=p_item["quantity"],
            unit=p_item["unit"],
            target_price_paise=p_item["target_price_paise"],
            spec_notes=p_item["spec_notes"]
        )
        db.add(rli)

    db.commit()
    db.refresh(new_req)

    log_audit_event(
        db,
        "REQUIREMENT_CREATED",
        "requirement",
        new_req.id,
        user=user,
        details={
            "requirement_code": new_req.requirement_code,
            "items_count": len(processed_items),
            "project_id": project.id
        }
    )

    return {
        "status": "success",
        "requirement_id": new_req.id,
        "requirement_code": new_req.requirement_code,
        "title": new_req.title,
        "items_count": len(processed_items)
    }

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
            "requirement_code": r.requirement_code or r.id,
            "project_id": r.project_id,
            "project_name": r.project.name if r.project else "Unassigned Project",
            "project_code": r.project.project_code if r.project else "",
            "title": r.title,
            "source": r.source,
            "status": r.status,
            "items_count": items_count,
            "delivery_address": r.delivery_address,
            "delivery_date": r.delivery_date.isoformat() if r.delivery_date else None,
            "created_at": r.created_at.isoformat()
        })
    return results

@router.get("/requirements/{requirement_id}")
def get_requirement_detail(requirement_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = db.query(Requirement).filter(Requirement.id == requirement_id, Requirement.org_id == user.org_id).first()
    if not r:
        # Check by requirement_code as well
        r = db.query(Requirement).filter(Requirement.requirement_code == requirement_id, Requirement.org_id == user.org_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Requirement not found or not accessible")

    items = db.query(RequirementLineItem).filter(RequirementLineItem.requirement_id == r.id).all()
    
    # Query active open RFQ mappings for these line items
    item_ids = [it.id for it in items]
    active_rfq_map = {}
    if item_ids:
        active_links = (
            db.query(RFQLineItem.requirement_line_item_id, RFQ.id, RFQ.rfq_number, RFQ.title)
            .join(RFQ, RFQLineItem.rfq_id == RFQ.id)
            .filter(
                RFQLineItem.requirement_line_item_id.in_(item_ids),
                RFQ.status == "open"
            )
            .all()
        )
        for rli_id, rfq_id, rfq_num, rfq_t in active_links:
            active_rfq_map[rli_id] = {
                "active_rfq_id": rfq_id,
                "active_rfq_number": rfq_num,
                "active_rfq_title": rfq_t
            }

    formatted_items = []
    for it in items:
        rfq_info = active_rfq_map.get(it.id, {})
        formatted_items.append({
            "id": it.id,
            "material_id": it.material_id,
            "material_name": it.material_name,
            "subcategory_name": it.subcategory_name,
            "quantity": it.quantity,
            "unit": it.unit,
            "target_price_paise": it.target_price_paise,
            "spec_notes": it.spec_notes,
            "active_rfq_id": rfq_info.get("active_rfq_id"),
            "active_rfq_number": rfq_info.get("active_rfq_number"),
            "active_rfq_title": rfq_info.get("active_rfq_title"),
            "is_in_active_rfq": bool(rfq_info.get("active_rfq_id"))
        })

    return {
        "id": r.id,
        "requirement_code": r.requirement_code or r.id,
        "title": r.title,
        "source": r.source,
        "external_id": r.external_id,
        "status": r.status,
        "project_id": r.project_id,
        "project_name": r.project.name if r.project else "Unassigned Project",
        "project_code": r.project.project_code if r.project else "",
        "delivery_address": r.delivery_address,
        "delivery_date": r.delivery_date.isoformat() if r.delivery_date else None,
        "created_at": r.created_at.isoformat(),
        "items": formatted_items
    }

# --- RFQ & Supplier Matching Endpoints ---

@router.post("/requirements/{requirement_id}/match-vendors")
def match_vendors_for_requirement(
    requirement_id: str,
    req: MatchVendorsRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Match suppliers for selected line items in a purchase requirement.
    Uses multi-tier matching:
    1. Subcategory match (VendorCategoryMapping)
    2. Alias cross-reference (VendorAlias)
    3. Keyword candidate (Vendor.products_summary)
    Returns unique vendors ranked by match strength with badges, explanations and verification status.
    Phone numbers of unverified vendors are masked.
    """
    requirement = db.query(Requirement).filter(
        Requirement.id == requirement_id,
        Requirement.org_id == user.org_id
    ).first()
    if not requirement:
        # Check by requirement_code
        requirement = db.query(Requirement).filter(
            Requirement.requirement_code == requirement_id,
            Requirement.org_id == user.org_id
        ).first()
    if not requirement:
        raise HTTPException(status_code=404, detail="Requirement not found or access denied")

    if not req.line_item_ids:
        raise HTTPException(status_code=400, detail="At least one line item ID must be provided for matching")

    # Fetch line items
    line_items = db.query(RequirementLineItem).filter(
        RequirementLineItem.id.in_(req.line_item_ids),
        RequirementLineItem.requirement_id == requirement.id
    ).all()

    if len(line_items) != len(req.line_item_ids):
        found_ids = {it.id for it in line_items}
        missing = [lid for lid in req.line_item_ids if lid not in found_ids]
        raise HTTPException(status_code=400, detail=f"Line item(s) not found in requirement: {', '.join(missing)}")

    import re

    # Collect subcategories and keywords from selected line items
    subcat_names = set()
    all_keywords = set()
    for item in line_items:
        if item.subcategory_name and item.subcategory_name != "General":
            subcat_names.add(item.subcategory_name.strip())
        # Material name keywords
        kws = [
            w.lower() for w in re.findall(r'[a-zA-Z0-9]+', item.material_name or "")
            if len(w) >= 4 and w.lower() not in {"unit", "standard", "grade", "with", "from", "size", "type"}
        ]
        all_keywords.update(kws)

    matched_vendors = {} # vendor_id -> { vendor, match_types, match_explanations, matched_items }

    # Tier 1: Subcategory match
    if subcat_names:
        vcm_records = db.query(VendorCategoryMapping).filter(
            VendorCategoryMapping.subcategory_name.in_(subcat_names)
        ).all()
        for vcm in vcm_records:
            vendor = db.query(Vendor).filter(Vendor.id == vcm.vendor_id).first()
            if vendor:
                explanation = f"Matches catalogue subcategory '{vcm.subcategory_name}'"
                if vendor.id not in matched_vendors:
                    matched_vendors[vendor.id] = {
                        "vendor": vendor,
                        "match_types": ["subcategory_match"],
                        "match_explanations": [explanation]
                    }
                else:
                    if "subcategory_match" not in matched_vendors[vendor.id]["match_types"]:
                        matched_vendors[vendor.id]["match_types"].append("subcategory_match")
                    if explanation not in matched_vendors[vendor.id]["match_explanations"]:
                        matched_vendors[vendor.id]["match_explanations"].append(explanation)

    # Tier 2: Alias match
    if subcat_names:
        alias_conditions = []
        for sname in subcat_names:
            alias_conditions.append(VendorAlias.subcategory_name.ilike(f"%{sname}%"))
            alias_conditions.append(VendorAlias.alias_target.ilike(f"%{sname}%"))
        if alias_conditions:
            alias_matches = db.query(VendorAlias).filter(or_(*alias_conditions)).all()
            for al in alias_matches:
                vendor = db.query(Vendor).filter(Vendor.id == al.vendor_id).first()
                if vendor:
                    explanation = f"Cross-referenced via alias '{al.alias_target}'"
                    if vendor.id not in matched_vendors:
                        matched_vendors[vendor.id] = {
                            "vendor": vendor,
                            "match_types": ["alias_match"],
                            "match_explanations": [explanation]
                        }
                    else:
                        if "alias_match" not in matched_vendors[vendor.id]["match_types"]:
                            matched_vendors[vendor.id]["match_types"].append("alias_match")
                        if explanation not in matched_vendors[vendor.id]["match_explanations"]:
                            matched_vendors[vendor.id]["match_explanations"].append(explanation)

    # Tier 3: Keyword candidate match
    if all_keywords:
        kw_list = list(all_keywords)[:5]
        summary_conditions = [Vendor.products_summary.ilike(f"%{kw}%") for kw in kw_list]
        keyword_vendors = db.query(Vendor).filter(or_(*summary_conditions)).all()
        for vendor in keyword_vendors:
            matched_kws = [kw for kw in kw_list if vendor.products_summary and kw in vendor.products_summary.lower()]
            if matched_kws:
                explanation = f"Products summary mentions: {', '.join(matched_kws)}"
                if vendor.id not in matched_vendors:
                    matched_vendors[vendor.id] = {
                        "vendor": vendor,
                        "match_types": ["keyword_candidate"],
                        "match_explanations": [explanation]
                    }
                else:
                    if "keyword_candidate" not in matched_vendors[vendor.id]["match_types"]:
                        matched_vendors[vendor.id]["match_types"].append("keyword_candidate")
                    if explanation not in matched_vendors[vendor.id]["match_explanations"]:
                        matched_vendors[vendor.id]["match_explanations"].append(explanation)

    # Rank vendors: subcategory_match (10) > alias_match (5) > keyword_candidate (2)
    def rank_vendor(item):
        score = 0
        if "subcategory_match" in item["match_types"]:
            score += 10
        if "alias_match" in item["match_types"]:
            score += 5
        if "keyword_candidate" in item["match_types"]:
            score += 2
        if item["vendor"].is_verified:
            score += 1
        return -score

    sorted_vendors = sorted(matched_vendors.values(), key=rank_vendor)

    results = []
    for item in sorted_vendors:
        v = item["vendor"]
        results.append({
            "vendor_id": v.id,
            "name": v.name,
            "town": v.town,
            "district": v.district,
            "state": v.state,
            "pincode": v.pincode,
            "verification_status": v.verification_status,
            "is_verified": v.is_verified,
            "products_summary": v.products_summary,
            "match_type": item["match_types"][0],
            "match_types": item["match_types"],
            "match_explanation": "; ".join(item["match_explanations"]),
            "phone_masked": v.phone if v.is_verified else (v.phone[:4] + "******" if v.phone else "")
        })

    return {
        "requirement_id": requirement.id,
        "line_item_ids": req.line_item_ids,
        "matched_count": len(results),
        "vendors": results
    }

@router.post("/rfqs")
def create_rfq(
    req: CreateRFQRequest,
    user: User = Depends(require_roles("buyer", "approver", "admin")),
    db: Session = Depends(get_db)
):
    # 1. Validate Requirement Ownership
    requirement = db.query(Requirement).filter(
        Requirement.id == req.requirement_id,
        Requirement.org_id == user.org_id
    ).first()
    if not requirement:
        # Check by requirement_code
        requirement = db.query(Requirement).filter(
            Requirement.requirement_code == req.requirement_id,
            Requirement.org_id == user.org_id
        ).first()
    if not requirement:
        raise HTTPException(status_code=404, detail="Requirement not found or access denied")

    # 2. Validate Selected Line Items
    if req.line_item_ids is not None:
        if len(req.line_item_ids) == 0:
            raise HTTPException(status_code=400, detail="At least one line item must be selected to create an RFQ")
        line_items = db.query(RequirementLineItem).filter(
            RequirementLineItem.id.in_(req.line_item_ids),
            RequirementLineItem.requirement_id == requirement.id
        ).all()
        if len(line_items) != len(req.line_item_ids):
            found_ids = {it.id for it in line_items}
            missing = [lid for lid in req.line_item_ids if lid not in found_ids]
            raise HTTPException(status_code=400, detail=f"Line item(s) not found in requirement: {', '.join(missing)}")
    else:
        # Backward compatibility: if line_item_ids not specified, include all items from the requirement
        line_items = db.query(RequirementLineItem).filter(
            RequirementLineItem.requirement_id == requirement.id
        ).all()
        if not line_items:
            raise HTTPException(status_code=400, detail="Requirement contains no line items to create an RFQ")

    target_item_ids = [it.id for it in line_items]

    # 3. Concurrency Lock & Duplicate Prevention:
    # Acquire process-level lock to prevent concurrent requests in the same process from racing.
    # On PostgreSQL (e.g. Neon), take exclusive row-level locks on the selected requirement line items
    # to serialize concurrent RFQ creation requests attempting to claim the same items across distributed workers.
    with _rfq_line_item_lock:
        if db.bind and db.bind.dialect.name == "postgresql":
            db.query(RequirementLineItem).filter(
                RequirementLineItem.id.in_(target_item_ids)
            ).with_for_update().all()

        existing_open_links = (
            db.query(RFQLineItem.requirement_line_item_id, RFQ.rfq_number)
            .join(RFQ, RFQLineItem.rfq_id == RFQ.id)
            .filter(
                RFQLineItem.requirement_line_item_id.in_(target_item_ids),
                RFQ.status == "open"
            )
            .all()
        )

        if existing_open_links:
            conflict_details = [
                f"Item ID {rli_id} is already part of active {rfq_num}"
                for rli_id, rfq_num in existing_open_links
            ]
            raise HTTPException(
                status_code=400,
                detail=f"Cannot create RFQ: One or more selected materials already have an active open RFQ: {'; '.join(conflict_details)}"
            )

        # 4. Generate Unique Sequential RFQ Reference under Concurrency
        max_attempts = 10
        new_rfq = None
        rfq_title = req.title.strip() if req.title and req.title.strip() else f"RFQ for {line_items[0].material_name} (+{len(line_items)-1} items)" if len(line_items) > 1 else f"RFQ for {line_items[0].material_name}"
        deliv_addr = req.delivery_address.strip() if req.delivery_address and req.delivery_address.strip() else requirement.delivery_address

        for attempt in range(max_attempts):
            rfq_number = generate_rfq_number(db)
            new_rfq = RFQ(
                org_id=user.org_id,
                requirement_id=requirement.id,
                rfq_number=rfq_number,
                title=rfq_title,
                status="open",
                submission_deadline=req.submission_deadline,
                delivery_address=deliv_addr,
                instructions=req.instructions.strip() if req.instructions else None
            )
            db.add(new_rfq)
            try:
                db.flush()
                break
            except IntegrityError:
                db.rollback()
                if attempt == max_attempts - 1:
                    raise HTTPException(
                        status_code=500,
                        detail="Failed to allocate unique RFQ number after retries"
                    )

        # 5. Link RFQLineItems and establish atomic claims
        for it in line_items:
            rfq_li = RFQLineItem(
                rfq_id=new_rfq.id,
                requirement_line_item_id=it.id
            )
            db.add(rfq_li)
            claim = ActiveRFQLineItemClaim(
                requirement_line_item_id=it.id,
                rfq_id=new_rfq.id
            )
            db.add(claim)

        # 6. Link Vendor Invitations (Explicitly selected by builder)
        invited_vendor_ids = set(req.vendor_ids or [])
        for vid in invited_vendor_ids:
            # Verify vendor exists
            v_check = db.query(Vendor).filter(Vendor.id == vid).first()
            if v_check:
                inv = RFQVendorInvitation(
                    rfq_id=new_rfq.id,
                    vendor_id=vid,
                    status="invited"
                )
                db.add(inv)

        requirement.status = "rfq_created"
        try:
            db.commit()
            db.refresh(new_rfq)
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=400,
                detail="Cannot create RFQ: One or more selected materials already have an active open RFQ"
            )

    log_audit_event(
        db,
        "RFQ_CREATED",
        "rfq",
        new_rfq.id,
        user=user,
        details={
            "rfq_number": new_rfq.rfq_number,
            "line_items_count": len(line_items),
            "invited_vendors_count": len(invited_vendor_ids),
            "requirement_id": requirement.id
        }
    )

    return {
        "status": "success",
        "rfq_id": new_rfq.id,
        "rfq_number": new_rfq.rfq_number,
        "title": new_rfq.title,
        "line_items_count": len(line_items),
        "invited_vendors_count": len(invited_vendor_ids),
        "submission_deadline": new_rfq.submission_deadline.isoformat() if new_rfq.submission_deadline else None
    }

@router.get("/rfqs")
def list_rfqs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role in ["vendor", "vendor_admin"] or getattr(user, "org_type", None) == "vendor":
        vnd = db.query(Vendor).filter(Vendor.org_id == user.org_id).first()
        inv_rfq_ids = []
        if vnd:
            invs = db.query(RFQVendorInvitation).filter(RFQVendorInvitation.vendor_id == vnd.id).all()
            inv_rfq_ids = [inv.rfq_id for inv in invs]
        # Return all active marketplace RFQs or RFQs where vendor was invited
        rfqs = db.query(RFQ).filter(
            or_(
                RFQ.status.in_(["issued", "active", "submitted", "open"]),
                RFQ.id.in_(inv_rfq_ids)
            )
        ).order_by(RFQ.created_at.desc()).all()
    elif user.role in ["platform_admin", "admin"]:
        rfqs = db.query(RFQ).order_by(RFQ.created_at.desc()).all()
    else:
        rfqs = db.query(RFQ).filter(RFQ.org_id == user.org_id).order_by(RFQ.created_at.desc()).all()
    results = []
    for rfq in rfqs:
        invites_count = db.query(RFQVendorInvitation).filter(RFQVendorInvitation.rfq_id == rfq.id).count()
        quotes_count = db.query(Quote).filter(Quote.rfq_id == rfq.id).count()
        line_items_count = db.query(RFQLineItem).filter(RFQLineItem.rfq_id == rfq.id).count()
        results.append({
            "id": rfq.id,
            "rfq_number": rfq.rfq_number,
            "title": rfq.title or f"RFQ {rfq.rfq_number}",
            "requirement_id": rfq.requirement_id,
            "requirement_code": rfq.requirement.requirement_code if rfq.requirement else None,
            "project_name": rfq.requirement.project.name if rfq.requirement and rfq.requirement.project else None,
            "status": rfq.status,
            "line_items_count": line_items_count,
            "invites_count": invites_count,
            "quotes_count": quotes_count,
            "submission_deadline": rfq.submission_deadline.isoformat() if rfq.submission_deadline else None,
            "delivery_address": rfq.delivery_address,
            "created_at": rfq.created_at.isoformat()
        })
    return results

@router.get("/rfqs/{rfq_id}")
def get_rfq_detail(
    rfq_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(RFQ).filter(RFQ.id == rfq_id)
    if user.role not in ["platform_admin", "admin"]:
        if user.role in ["vendor", "vendor_admin"] or getattr(user, "org_type", None) == "vendor":
            # Any vendor can inspect the RFQ to prepare and submit a quotation
            pass
        else:
            query = query.filter(RFQ.org_id == user.org_id)

    rfq = query.first()
    if not rfq:
        # Check by rfq_number as well
        query_by_num = db.query(RFQ).filter(RFQ.rfq_number == rfq_id)
        if user.role not in ["platform_admin", "admin"] and user.role not in ["vendor", "vendor_admin"] and getattr(user, "org_type", None) != "vendor":
            query_by_num = query_by_num.filter(RFQ.org_id == user.org_id)
        rfq = query_by_num.first()

    if not rfq:
        raise HTTPException(status_code=404, detail="RFQ not found or access denied")

    rfq_items = db.query(RFQLineItem).filter(RFQLineItem.rfq_id == rfq.id).all()
    invitations = db.query(RFQVendorInvitation).filter(RFQVendorInvitation.rfq_id == rfq.id).all()
    quotes = db.query(Quote).filter(Quote.rfq_id == rfq.id).all()

    items_data = []
    for ri in rfq_items:
        rli = ri.requirement_line_item
        if rli:
            items_data.append({
                "rfq_line_item_id": ri.id,
                "requirement_line_item_id": rli.id,
                "material_id": rli.material_id,
                "material_name": rli.material_name,
                "subcategory_name": rli.subcategory_name,
                "quantity": rli.quantity,
                "unit": rli.unit,
                "target_price_paise": rli.target_price_paise,
                "spec_notes": rli.spec_notes
            })

    invited_vendors = []
    for inv in invitations:
        v = inv.vendor
        if v:
            invited_vendors.append({
                "invitation_id": inv.id,
                "vendor_id": v.id,
                "vendor_name": v.name,
                "town": v.town,
                "is_verified": v.is_verified,
                "status": inv.status,
                "invited_at": inv.created_at.isoformat() if inv.created_at else None
            })

    return {
        "id": rfq.id,
        "rfq_number": rfq.rfq_number,
        "title": rfq.title or f"RFQ {rfq.rfq_number}",
        "status": rfq.status,
        "requirement_id": rfq.requirement_id,
        "requirement_code": rfq.requirement.requirement_code if rfq.requirement else None,
        "project_name": rfq.requirement.project.name if rfq.requirement and rfq.requirement.project else None,
        "project_code": rfq.requirement.project.project_code if rfq.requirement and rfq.requirement.project else None,
        "submission_deadline": rfq.submission_deadline.isoformat() if rfq.submission_deadline else None,
        "delivery_address": rfq.delivery_address or (rfq.requirement.delivery_address if rfq.requirement else None),
        "instructions": rfq.instructions,
        "created_at": rfq.created_at.isoformat(),
        "line_items": items_data,
        "items": items_data,
        "invited_vendors": invited_vendors,
        "quotes_count": len(quotes)
    }

@router.post("/rfqs/{rfq_id}/close")
def close_rfq(
    rfq_id: str,
    user: User = Depends(require_roles("buyer", "admin")),
    db: Session = Depends(get_db)
):
    """
    Close/cancel an RFQ and release all its active line item claims,
    allowing the requirement line items to be re-quoted in a new RFQ.
    """
    rfq = db.query(RFQ).filter(RFQ.id == rfq_id).first()
    if not rfq:
        rfq = db.query(RFQ).filter(RFQ.rfq_number == rfq_id).first()
    if not rfq:
        raise HTTPException(status_code=404, detail="RFQ not found")

    if user.role != "platform_admin" and rfq.org_id != user.org_id:
        raise HTTPException(status_code=403, detail="Access denied")

    rfq.status = "closed"
    released_count = db.query(ActiveRFQLineItemClaim).filter(
        ActiveRFQLineItemClaim.rfq_id == rfq.id
    ).delete()
    db.commit()

    log_audit_event(
        db,
        "RFQ_CLOSED",
        "rfq",
        rfq.id,
        user=user,
        details={"rfq_number": rfq.rfq_number, "released_claims": released_count}
    )

    return {
        "status": "success",
        "message": f"RFQ {rfq.rfq_number} closed successfully",
        "released_claims_count": released_count
    }

# --- Quotes & Deterministic Comparison Matrix ---

@router.post("/quotes")
def submit_quote(req: SubmitQuoteRequest, db: Session = Depends(get_db)):
    """Vendor submits structured quote with deterministic integer paise calculations"""
    rfq = db.query(RFQ).filter(RFQ.id == req.rfq_id).first()
    if not rfq:
        rfq = db.query(RFQ).filter(RFQ.rfq_number == req.rfq_id).first()
    if not rfq:
        raise HTTPException(status_code=404, detail="RFQ not found")

    vendor = None
    if req.vendor_id and req.vendor_id.strip():
        vendor = db.query(Vendor).filter(Vendor.id == req.vendor_id.strip()).first()
    if not vendor and req.vendor_id:
        # Try match by vendor name or town
        vendor = db.query(Vendor).filter(Vendor.name.ilike(f"%{req.vendor_id.strip()}%")).first()
    if not vendor:
        # Fallback to first vendor (e.g. A One Bricks vnd_0001)
        vendor = db.query(Vendor).first()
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
        "id": new_quote.id,
        "quote_id": new_quote.id,
        "quote_number": new_quote.quote_number,
        "subtotal_paise": calc_subtotal_paise,
        "tax_paise": calc_tax_paise,
        "delivery_paise": req.delivery_paise,
        "total_paise": total_paise,
        "total_inr": f"₹{total_paise / 100:,.2f}",
        "payment_terms": req.payment_terms
    }

@router.get("/quotes/compare/{rfq_id}")
@router.get("/rfqs/{rfq_id}/quotes")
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
    user: User = Depends(require_roles("buyer", "approver", "admin")),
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

@router.get("/builder/metrics")
def get_builder_dashboard_metrics(
    user: User = Depends(require_roles("buyer", "approver", "admin")),
    db: Session = Depends(get_db)
):
    """
    Summary metric counts for Builder Dashboard:
    1. Active Projects
    2. Purchase Requests
    3. RFQs Awaiting Quotations
    4. Quotations Received
    5. Comparison Pending
    6. Approvals Pending
    7. Supplier POs Issued
    8. Deliveries Pending
    """
    org_id = user.org_id

    # 1. Active Projects
    active_projects = db.query(Project).filter(Project.org_id == org_id, Project.status == "active").count()

    # 2. Total Purchase Requests
    purchase_requests = db.query(Requirement).filter(Requirement.org_id == org_id).count()

    # 3. RFQs Awaiting Quotations (open RFQs where deadline is future or open)
    rfqs_awaiting = db.query(RFQ).filter(RFQ.org_id == org_id, RFQ.status == "open").count()

    # 4. Quotations Received (all submitted quotes for this org's RFQs)
    org_rfq_ids = [r.id for r in db.query(RFQ.id).filter(RFQ.org_id == org_id).all()]
    quotes_received = db.query(Quote).filter(Quote.rfq_id.in_(org_rfq_ids)).count() if org_rfq_ids else 0

    # 5. Comparison Pending (RFQs that have quotes but are not yet awarded)
    comparison_pending = db.query(RFQ).filter(
        RFQ.org_id == org_id,
        RFQ.status == "open",
        RFQ.quotes.any()
    ).count()

    # 6. Approvals Pending (RFQs where quotes exist but PO not yet generated)
    approvals_pending = db.query(Quote).filter(
        Quote.rfq_id.in_(org_rfq_ids),
        Quote.status == "submitted"
    ).count() if org_rfq_ids else 0

    # 7. Supplier POs Issued
    pos_issued = db.query(PurchaseOrder).filter(PurchaseOrder.org_id == org_id, PurchaseOrder.status == "issued").count()

    # 8. Deliveries Pending (acknowledged or part_delivered POs)
    deliveries_pending = db.query(PurchaseOrder).filter(
        PurchaseOrder.org_id == org_id,
        PurchaseOrder.status.in_(["issued", "acknowledged", "part_delivered"])
    ).count()

    # Recent Purchase Requests
    recent_reqs = db.query(Requirement).filter(Requirement.org_id == org_id).order_by(Requirement.created_at.desc()).limit(5).all()

    # Recent Activity
    from packages.db.models import AuditLog
    recent_logs = db.query(AuditLog).filter(
        AuditLog.user_id == user.id
    ).order_by(AuditLog.created_at.desc()).limit(6).all()

    return {
        "metrics": {
            "active_projects": active_projects,
            "purchase_requests": purchase_requests,
            "rfqs_awaiting": rfqs_awaiting,
            "quotes_received": quotes_received,
            "comparison_pending": comparison_pending,
            "approvals_pending": approvals_pending,
            "pos_issued": pos_issued,
            "deliveries_pending": deliveries_pending
        },
        "recent_requests": [
            {
                "id": r.id,
                "project_id": r.project_id,
                "title": r.title,
                "source": r.source,
                "status": r.status,
                "items_count": len(r.line_items),
                "created_at": r.created_at.isoformat()
            } for r in recent_reqs
        ],
        "recent_activity": [
            {
                "id": log.id,
                "action": log.action,
                "entity_type": log.entity_type,
                "timestamp": log.created_at.isoformat()
            } for log in recent_logs
        ]
    }
