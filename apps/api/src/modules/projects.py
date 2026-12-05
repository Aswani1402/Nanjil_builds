from typing import Optional, List
from datetime import datetime, timezone
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func

from packages.db.session import get_db
from packages.db.models import (
    Project, User, Requirement, RFQ, Quote, PurchaseOrder
)
from apps.api.src.core.security import get_current_user, log_audit_event

router = APIRouter(prefix="/projects", tags=["Builder Projects"])

class CreateProjectRequest(BaseModel):
    name: str
    project_code: Optional[str] = None
    site_address: str
    town: str = "Nagercoil"
    pincode: str = "629001"
    budget_paise: int = 0
    budget_inr: Optional[float] = None
    external_ref: Optional[str] = None
    amal_ref: Optional[str] = None

class UpdateProjectRequest(BaseModel):
    name: Optional[str] = None
    site_address: Optional[str] = None
    town: Optional[str] = None
    pincode: Optional[str] = None
    budget_paise: Optional[int] = None
    budget_inr: Optional[float] = None
    status: Optional[str] = None

def generate_project_code(db: Session) -> str:
    """Generate permanent readable project reference, e.g. NB-2026-0042"""
    current_year = datetime.now(timezone.utc).year
    prefix = f"NB-{current_year}-"
    # Query all existing codes for this year to accurately determine true max sequence number
    existing_codes = db.query(Project.project_code).filter(Project.project_code.like(f"{prefix}%")).all()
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
    return f"{prefix}{new_num:04d}"

@router.get("")
def list_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List projects scoped strictly by user organization (Tenant Isolation)"""
    projects = db.query(Project).filter(Project.org_id == user.org_id).order_by(Project.created_at.desc()).all()
    results = []
    for p in projects:
        req_count = db.query(Requirement).filter(Requirement.project_id == p.id).count()
        po_count = db.query(PurchaseOrder).filter(PurchaseOrder.project_id == p.id).count()
        results.append({
            "id": p.id,
            "name": p.name,
            "project_code": p.project_code,
            "site_address": p.site_address,
            "town": p.town,
            "pincode": p.pincode,
            "budget_paise": p.budget_paise,
            "budget_inr": f"₹{p.budget_paise / 100:,.2f}",
            "status": p.status,
            "requirements_count": req_count,
            "pos_count": po_count,
            "created_at": p.created_at.isoformat()
        })
    return results

from sqlalchemy.exc import IntegrityError

@router.post("")
def create_project(req: CreateProjectRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create a new construction project with permanent project ID (collision-safe under concurrency)"""
    calculated_budget = req.budget_paise
    if req.budget_inr is not None:
        calculated_budget = int(round(req.budget_inr * 100))

    max_attempts = 10
    new_project = None
    for attempt in range(max_attempts):
        if req.project_code and attempt == 0:
            existing = db.query(Project).filter(Project.project_code == req.project_code).first()
            if existing:
                raise HTTPException(status_code=400, detail="Project code already exists")
            code = req.project_code
        else:
            code = generate_project_code(db)

        new_project = Project(
            org_id=user.org_id,
            name=req.name,
            project_code=code,
            site_address=req.site_address,
            town=req.town,
            pincode=req.pincode,
            budget_paise=calculated_budget,
            status="active"
        )
        db.add(new_project)
        try:
            db.commit()
            db.refresh(new_project)
            break
        except IntegrityError:
            db.rollback()
            if req.project_code:
                raise HTTPException(status_code=400, detail="Project code already exists")
            if attempt == max_attempts - 1:
                raise HTTPException(status_code=500, detail="Failed to allocate unique project code after retries")

    log_audit_event(db, "PROJECT_CREATED", "project", new_project.id, user=user)

    return {
        "id": new_project.id,
        "name": new_project.name,
        "project_code": new_project.project_code,
        "town": new_project.town,
        "pincode": new_project.pincode,
        "status": new_project.status
    }

@router.get("/{project_id}")
def get_project_details(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = db.query(Project).filter(Project.id == project_id, Project.org_id == user.org_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    # Fetch associated requirements, rfqs, and pos
    requirements = db.query(Requirement).filter(Requirement.project_id == p.id).order_by(Requirement.created_at.desc()).all()
    req_ids = [r.id for r in requirements]
    rfqs = db.query(RFQ).filter(RFQ.requirement_id.in_(req_ids)).all() if req_ids else []
    pos = db.query(PurchaseOrder).filter(PurchaseOrder.project_id == p.id).all()

    return {
        "id": p.id,
        "name": p.name,
        "project_code": p.project_code,
        "site_address": p.site_address,
        "town": p.town,
        "pincode": p.pincode,
        "budget_paise": p.budget_paise,
        "budget_inr": f"₹{p.budget_paise / 100:,.2f}",
        "status": p.status,
        "created_at": p.created_at.isoformat(),
        "requirements": [
            {
                "id": r.id,
                "title": r.title,
                "status": r.status,
                "source": r.source,
                "delivery_date": r.delivery_date.isoformat() if r.delivery_date else None,
                "items_count": len(r.line_items)
            } for r in requirements
        ],
        "rfqs": [
            {
                "id": rfq.id,
                "rfq_number": rfq.rfq_number,
                "status": rfq.status,
                "invites_count": len(rfq.invitations),
                "quotes_count": len(rfq.quotes)
            } for rfq in rfqs
        ],
        "purchase_orders": [
            {
                "id": po.id,
                "po_number": po.po_number,
                "total_inr": f"₹{po.total_paise / 100:,.2f}",
                "status": po.status,
                "vendor_name": po.vendor.name if po.vendor else "Supplier"
            } for po in pos
        ]
    }

@router.patch("/{project_id}")
def update_project(
    project_id: str,
    req: UpdateProjectRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p = db.query(Project).filter(Project.id == project_id, Project.org_id == user.org_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    if req.name is not None:
        p.name = req.name
    if req.site_address is not None:
        p.site_address = req.site_address
    if req.town is not None:
        p.town = req.town
    if req.pincode is not None:
        p.pincode = req.pincode
    if req.budget_inr is not None:
        p.budget_paise = int(round(req.budget_inr * 100))
    elif req.budget_paise is not None:
        p.budget_paise = req.budget_paise
    if req.status is not None:
        p.status = req.status

    db.commit()
    log_audit_event(db, "PROJECT_UPDATED", "project", p.id, user=user)

    return {
        "id": p.id,
        "name": p.name,
        "project_code": p.project_code,
        "status": p.status,
        "budget_paise": p.budget_paise,
        "budget_inr": f"₹{p.budget_paise / 100:,.2f}" if p.budget_paise else "₹0.00"
    }
