import os
import json
import time
import hmac
import hashlib
from typing import List, Optional
from datetime import date
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, Header, Request, status
from sqlalchemy.orm import Session
from sqlalchemy import or_

from packages.db.session import get_db
from packages.db.models import (
    Requirement, RequirementLineItem, AmalSyncLog, Project, Organization, User,
    IntegrationCredential
)
from apps.api.src.core.security import get_optional_current_user, log_audit_event
from apps.api.src.modules.procurement import _is_unique_violation, generate_requirement_code
from sqlalchemy.exc import IntegrityError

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

def resolve_integration_secret(client_id: str, db: Session) -> Optional[tuple[str, str]]:
    """
    Look up shared HMAC secret and authorized org_id for a given client_id.
    First checks database integration_credentials, then environment variable configuration.
    Returns (secret_key, org_id) or None.
    """
    # 1. Database table check
    cred = db.query(IntegrationCredential).filter(
        IntegrationCredential.client_id == client_id,
        IntegrationCredential.integration_name == "amal"
    ).first()
    if cred:
        if not cred.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Integration key is deactivated"
            )
        return cred.secret_key, cred.org_id

    # 2. Environment fallback (stored outside Git/source code)
    env_secrets_raw = os.getenv("AMAL_INTEGRATION_SECRETS")
    if env_secrets_raw:
        try:
            secrets_dict = json.loads(env_secrets_raw)
            if client_id in secrets_dict:
                entry = secrets_dict[client_id]
                return entry["secret_key"], entry["org_id"]
        except Exception:
            pass

    return None

@router.post("/webhook/indent")
async def ingest_amal_indent(
    request: Request,
    x_amal_key_id: Optional[str] = Header(None, alias="X-Amal-Key-Id"),
    x_amal_timestamp: Optional[str] = Header(None, alias="X-Amal-Timestamp"),
    x_amal_signature: Optional[str] = Header(None, alias="X-Amal-Signature"),
    db: Session = Depends(get_db)
):
    """
    Secure, multi-tenant inbound intake endpoint for Amal ERP.
    Verifies HMAC-SHA256 signature over exact raw request body.
    Enforces 5-minute replay window and scopes all operations strictly
    to the authenticated builder organization.
    """
    # 1. Mandatory Header Verification (No anonymous or unsigned requests permitted)
    if not x_amal_key_id or not x_amal_timestamp or not x_amal_signature:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required: Missing required Amal integration headers (X-Amal-Key-Id, X-Amal-Timestamp, X-Amal-Signature)"
        )

    # 2. Timestamp & Replay Window (5 minutes = 300 seconds)
    try:
        ts = int(x_amal_timestamp)
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid X-Amal-Timestamp format; must be integer epoch seconds"
        )

    current_time = int(time.time())
    if abs(current_time - ts) > 300:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Webhook timestamp outside 5-minute replay window"
        )

    # 3. Resolve Integration Secret & Authorized Organization
    resolved = resolve_integration_secret(x_amal_key_id.strip(), db)
    if not resolved:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unknown or unauthorized integration key"
        )
    secret_key, authorized_org_id = resolved

    # 4. Read Raw Body & Verify HMAC-SHA256 Signature (Constant-Time)
    raw_body = await request.body()
    # Signed payload binds the signed timestamp to the raw request body: f"{timestamp}." + raw_body
    signed_payload = f"{ts}.".encode("utf-8") + raw_body
    expected_sig = hmac.new(
        secret_key.encode("utf-8"),
        signed_payload,
        hashlib.sha256
    ).hexdigest()

    if not hmac.compare_digest(expected_sig.lower(), x_amal_signature.strip().lower()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid HMAC-SHA256 signature"
        )

    # 5. Parse JSON Payload
    try:
        payload_data = json.loads(raw_body.decode("utf-8"))
        payload = AmalIndentPayload.model_validate(payload_data)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid indent payload format: {str(e)}"
        )

    # 6. Idempotency Check Scoped to Authorized Organization
    existing_sync = db.query(AmalSyncLog).filter(
        AmalSyncLog.org_id == authorized_org_id,
        AmalSyncLog.external_indent_id == payload.external_indent_id
    ).first()

    existing_req = db.query(Requirement).filter(
        Requirement.org_id == authorized_org_id,
        Requirement.external_id == payload.external_indent_id
    ).first()

    if (existing_sync and existing_sync.status == "processed") or existing_req:
        req_id = existing_req.id if existing_req else existing_sync.requirement_id
        req_code = existing_req.requirement_code if existing_req else None
        return {
            "status": "already_processed",
            "message": "Indent was previously ingested (idempotent duplicate event)",
            "requirement_id": req_id,
            "requirement_code": req_code
        }

    # 7. Validate Items
    if not payload.items or len(payload.items) == 0:
        error_log = AmalSyncLog(
            org_id=authorized_org_id,
            external_indent_id=payload.external_indent_id,
            status="error",
            request_payload=json.dumps(payload.model_dump(), default=str),
            response_payload=json.dumps({"error": "Amal indent must contain at least one line item"})
        )
        db.add(error_log)
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Amal indent must contain at least one line item")

    for idx, item in enumerate(payload.items):
        if item.quantity <= 0:
            error_log = AmalSyncLog(
                org_id=authorized_org_id,
                external_indent_id=payload.external_indent_id,
                status="error",
                request_payload=json.dumps(payload.model_dump(), default=str),
                response_payload=json.dumps({"error": f"Item #{idx+1} quantity must be greater than zero"})
            )
            db.add(error_log)
            db.commit()
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Item #{idx+1} quantity must be greater than zero")

    # 8. Match Project Strictly within Authorized Organization
    project = db.query(Project).filter(
        Project.project_code == payload.project_code,
        Project.org_id == authorized_org_id
    ).first()
    if not project:
        project = db.query(Project).filter(
            Project.id == payload.project_code,
            Project.org_id == authorized_org_id
        ).first()

    if not project:
        # Check if project exists in another organization (Cross-Tenant Attempt)
        other_project = db.query(Project).filter(
            or_(Project.project_code == payload.project_code, Project.id == payload.project_code)
        ).first()
        if other_project:
            error_log = AmalSyncLog(
                org_id=authorized_org_id,
                external_indent_id=payload.external_indent_id,
                status="error",
                request_payload=json.dumps(payload.model_dump(), default=str),
                response_payload=json.dumps({"error": "Forbidden: Project belongs to another organization"})
            )
            db.add(error_log)
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Forbidden: Project does not belong to the authenticated builder organization"
            )

        error_log = AmalSyncLog(
            org_id=authorized_org_id,
            external_indent_id=payload.external_indent_id,
            status="error",
            request_payload=json.dumps(payload.model_dump(), default=str),
            response_payload=json.dumps({"error": f"Project reference '{payload.project_code}' not found in organization"})
        )
        db.add(error_log)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Project reference '{payload.project_code}' not found in authorized organization"
        )

    # Find a builder user in the authorized organization for attribution
    builder_user = db.query(User).filter(User.org_id == authorized_org_id).first()
    user_id = builder_user.id if builder_user else "usr_admin_001"

    # 9. Generate Safe Sequential Requirement Code using UTC Creation Date
    # Delivery date never influences permanent requirement code.
    max_attempts = 10
    new_req = None
    for attempt in range(max_attempts):
        code = generate_requirement_code(db)
        new_req = Requirement(
            org_id=authorized_org_id,
            project_id=project.id,
            requirement_code=code,
            title=f"[Amal ERP] {payload.title}",
            source="amal",
            external_id=payload.external_indent_id,
            status="submitted",
            delivery_address=payload.site_address,
            delivery_date=payload.delivery_date,
            created_by=user_id
        )
        try:
            with db.begin_nested():
                db.add(new_req)
                db.flush()
            break
        except IntegrityError as exc:
            if not _is_unique_violation(exc, ("requirement_code", "ix_requirements_requirement_code")):
                db.rollback()
                raise
            if attempt == max_attempts - 1:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to allocate unique requirement code after retries"
                )

    # 10. Insert Line Items
    for item in payload.items:
        rli = RequirementLineItem(
            requirement_id=new_req.id,
            material_name=item.material_name.strip(),
            subcategory_name=item.category_hint.strip() if item.category_hint else "General",
            quantity=item.quantity,
            unit=item.unit.strip(),
            spec_notes=item.spec.strip() if item.spec else None
        )
        db.add(rli)

    # 11. Record Processed Sync Log (Scoped to Org)
    sync_log = AmalSyncLog(
        org_id=authorized_org_id,
        external_indent_id=payload.external_indent_id,
        status="processed",
        requirement_id=new_req.id,
        request_payload=json.dumps(payload.model_dump(), default=str),
        response_payload=json.dumps({
            "status": "created",
            "requirement_id": new_req.id,
            "requirement_code": new_req.requirement_code
        })
    )
    db.add(sync_log)
    db.commit()

    log_audit_event(
        db,
        "AMAL_INDENT_INGESTED",
        "requirement",
        new_req.id,
        org_id=authorized_org_id,
        details={
            "external_indent_id": payload.external_indent_id,
            "requirement_code": new_req.requirement_code,
            "items_count": len(payload.items),
            "project_code": project.project_code,
            "key_id": x_amal_key_id
        }
    )

    return {
        "status": "success",
        "requirement_id": new_req.id,
        "requirement_code": new_req.requirement_code,
        "external_indent_id": payload.external_indent_id,
        "message": "Amal indent successfully mapped to canonical requirement"
    }

@router.get("/status/{external_indent_id}")
def get_amal_indent_status(
    external_indent_id: str,
    x_amal_key_id: Optional[str] = Header(None),
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    """Allow Amal (key-authenticated) or the owning builder org to poll external indent status."""
    authorized_org_id = None
    if x_amal_key_id:
        creds = resolve_integration_secret(x_amal_key_id, db)
        if not creds:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Amal integration key ID")
        _, authorized_org_id = creds
    elif current_user and current_user.role in {"buyer", "builder", "approver", "admin", "platform_admin"}:
        authorized_org_id = current_user.org_id
    else:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required to query external indent status",
        )

    query = db.query(AmalSyncLog).filter(AmalSyncLog.external_indent_id == external_indent_id)
    if not (current_user and current_user.role == "platform_admin" and not x_amal_key_id):
        query = query.filter(AmalSyncLog.org_id == authorized_org_id)
    sync = query.first()
    if not sync:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="External indent not found")

    req = db.query(Requirement).filter(Requirement.id == sync.requirement_id).first()
    return {
        "external_indent_id": external_indent_id,
        "requirement_id": sync.requirement_id,
        "sync_status": sync.status,
        "procurement_status": req.status if req else "unknown",
        "created_at": sync.created_at.isoformat()
    }
