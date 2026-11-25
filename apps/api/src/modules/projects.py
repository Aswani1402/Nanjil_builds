from typing import Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from packages.db.session import get_db
from packages.db.models import Project, User
from apps.api.src.core.security import get_current_user, log_audit_event

router = APIRouter(prefix="/projects", tags=["Builder Projects"])

class CreateProjectRequest(BaseModel):
    name: str
    project_code: str
    site_address: str
    town: str = "Nagercoil"
    pincode: str = "629001"
    budget_paise: int = 0

@router.get("")
def list_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List projects scoped strictly by user organization (Tenant Isolation)"""
    projects = db.query(Project).filter(Project.org_id == user.org_id).order_by(Project.created_at.desc()).all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "project_code": p.project_code,
            "site_address": p.site_address,
            "town": p.town,
            "pincode": p.pincode,
            "budget_paise": p.budget_paise,
            "budget_inr": f"₹{p.budget_paise / 100:,.2f}",
            "status": p.status,
            "created_at": p.created_at.isoformat()
        } for p in projects
    ]

@router.post("")
def create_project(req: CreateProjectRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create a new construction project with permanent project ID"""
    existing = db.query(Project).filter(Project.project_code == req.project_code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Project code already exists")

    new_project = Project(
        org_id=user.org_id,
        name=req.name,
        project_code=req.project_code,
        site_address=req.site_address,
        town=req.town,
        pincode=req.pincode,
        budget_paise=req.budget_paise,
        status="active"
    )
    db.add(new_project)
    db.commit()
    db.refresh(new_project)

    log_audit_event(db, "PROJECT_CREATED", "project", new_project.id, user=user)

    return {
        "id": new_project.id,
        "name": new_project.name,
        "project_code": new_project.project_code,
        "status": new_project.status
    }

@router.get("/{project_id}")
def get_project_details(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = db.query(Project).filter(Project.id == project_id, Project.org_id == user.org_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")
    return {
        "id": p.id,
        "name": p.name,
        "project_code": p.project_code,
        "site_address": p.site_address,
        "town": p.town,
        "pincode": p.pincode,
        "budget_paise": p.budget_paise,
        "budget_inr": f"₹{p.budget_paise / 100:,.2f}",
        "status": p.status
    }
