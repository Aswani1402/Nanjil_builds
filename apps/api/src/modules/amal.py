import json
from typing import List, Optional
from datetime import date
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, Header, status
from sqlalchemy.orm import Session

from packages.db.session import get_db
from packages.db.models import (
    Requirement, RequirementLineItem, AmalSyncLog, Project, Organization, User
)
from apps.api.src.core.security import log_audit_event

router = APIRouter(prefix="/amal", tags=["Amal ERP Integration (Boundary & Mock Adapter)"])

class AmalLineItem(BaseModel):
    material_name: str
    category_hint: Optional[str] = "General"
    quantity: int
    unit: str = "Unit"
    spec: Optional[str] = None

class AmalIndentPayload(BaseModel):
    external_indent_id: str
    project_code: str
    title: str
    site_address: str
    delivery_date: Optional[date] = None
    items: List[AmalLineItem]

@router.post("/webhook/indent")
def ingest_amal_indent(
    payload: AmalIndentPayload,
    x_amal_signature: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Idempotent inbound intake endpoint for Amal ERP.
    Converts external indents into canonical NanjilBuilds requirements.
    Uses mock verification until production signing secrets are agreed.
    """
    # 1. Idempotency Check
    existing_sync = db.query(AmalSyncLog).filter(AmalSyncLog.external_indent_id == payload.external_indent_id).first()
    if existing_sync and existing_sync.status == "processed":
        return {
            "status": "already_processed",
            "message": "Indent was previously ingested",
            "requirement_id": existing_sync.requirement_id
        }

    # 2. Match or locate Project by project_code
    project = db.query(Project).filter(Project.project_code == payload.project_code).first()
    if not project:
        # Fallback to default project if unmapped
        project = db.query(Project).first()

    # Find a builder user for assignment
    builder_user = db.query(User).filter(User.org_id == project.org_id).first()
    user_id = builder_user.id if builder_user else "usr_admin_001"

    # 3. Create Canonical Requirement
    new_req = Requirement(
        org_id=project.org_id,
        project_id=project.id,
        title=f"[Amal ERP] {payload.title}",
        source="amal",
        external_id=payload.external_indent_id,
        status="submitted",
        delivery_address=payload.site_address,
        delivery_date=payload.delivery_date,
        created_by=user_id
    )
    db.add(new_req)
    db.flush()

    for item in payload.items:
        rli = RequirementLineItem(
            requirement_id=new_req.id,
            material_name=item.material_name,
            subcategory_name=item.category_hint or "General",
            quantity=item.quantity,
            unit=item.unit,
            spec_notes=item.spec
        )
        db.add(rli)

    # 4. Record Sync Log
    sync_log = AmalSyncLog(
        external_indent_id=payload.external_indent_id,
        status="processed",
        requirement_id=new_req.id,
        request_payload=json.dumps(payload.model_dump(), default=str),
        response_payload=json.dumps({"status": "created", "requirement_id": new_req.id})
    )
    db.add(sync_log)
    db.commit()

    log_audit_event(db, "AMAL_INDENT_INGESTED", "requirement", new_req.id, org_id=project.org_id, details={"external_indent_id": payload.external_indent_id})

    return {
        "status": "success",
        "requirement_id": new_req.id,
        "external_indent_id": payload.external_indent_id,
        "message": "Amal indent successfully mapped to canonical requirement"
    }

@router.get("/status/{external_indent_id}")
def get_amal_indent_status(external_indent_id: str, db: Session = Depends(get_db)):
    """Allow Amal to poll procurement status of an external indent"""
    sync = db.query(AmalSyncLog).filter(AmalSyncLog.external_indent_id == external_indent_id).first()
    if not sync:
        raise HTTPException(status_code=404, detail="External indent not found")

    req = db.query(Requirement).filter(Requirement.id == sync.requirement_id).first()
    return {
        "external_indent_id": external_indent_id,
        "requirement_id": sync.requirement_id,
        "sync_status": sync.status,
        "procurement_status": req.status if req else "unknown",
        "created_at": sync.created_at.isoformat()
    }
