from typing import Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from apps.api.src.core.security import (
    verify_password, hash_password, create_access_token,
    get_current_user, log_audit_event
)
from packages.db.session import get_db
from packages.db.models import User, Organization

router = APIRouter(prefix="/auth", tags=["Authentication"])

class RegisterRequest(BaseModel):
    email: str
    password: str
    full_name: str
    phone: Optional[str] = None
    org_name: Optional[str] = None
    org_type: str = "builder" # builder or vendor (admin strictly prohibited)
    role: Optional[str] = None # buyer, vendor_admin

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    email: str
    full_name: str
    role: str
    org_id: str
    org_name: str
    org_type: str

@router.post("/login", response_model=TokenResponse)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == form_data.username).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(status_code=400, detail="Account is deactivated")

    access_token = create_access_token(data={"sub": user.id, "role": user.role, "org_id": user.org_id})
    org = db.query(Organization).filter(Organization.id == user.org_id).first()

    log_audit_event(db, "LOGIN_SUCCESS", "user", user.id, user=user)

    return TokenResponse(
        access_token=access_token,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        org_id=user.org_id,
        org_name=org.name if org else "",
        org_type=org.org_type if org else ""
    )

@router.post("/register", response_model=TokenResponse)
def register(req: RegisterRequest, db: Session = Depends(get_db)):
    # Security Guard: Admin accounts cannot be created via public registration
    if req.role == "admin" or req.org_type == "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Public admin registration is not permitted. Admin accounts must be securely provisioned."
        )

    if req.org_type not in ["builder", "vendor"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid account type. Must be either 'builder' or 'vendor'."
        )

    existing = db.query(User).filter(User.email == req.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email is already registered")

    # Determine role & org name if omitted
    assigned_role = req.role or ("vendor_admin" if req.org_type == "vendor" else "buyer")
    effective_org_name = req.org_name or f"{req.full_name}'s {req.org_type.capitalize()} Group"

    # Generate slug for org
    import re
    slug = re.sub(r'[^a-z0-9]+', '-', effective_org_name.lower()).strip('-')
    if not slug:
        slug = f"{req.org_type}-{int(datetime.utcnow().timestamp())}"

    existing_org = db.query(Organization).filter(Organization.slug == slug).first()
    if not existing_org:
        new_org = Organization(
            name=effective_org_name,
            slug=slug,
            org_type=req.org_type
        )
        db.add(new_org)
        db.flush()
        org_id = new_org.id
    else:
        org_id = existing_org.id

    new_user = User(
        org_id=org_id,
        email=req.email,
        phone=req.phone,
        hashed_password=hash_password(req.password),
        full_name=req.full_name,
        role=assigned_role,
        is_active=True,
        is_verified=True
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    log_audit_event(db, "USER_REGISTERED", "user", new_user.id, user=new_user)

    access_token = create_access_token(data={"sub": new_user.id, "role": new_user.role, "org_id": new_user.org_id})
    return TokenResponse(
        access_token=access_token,
        user_id=new_user.id,
        email=new_user.email,
        full_name=new_user.full_name,
        role=new_user.role,
        org_id=new_user.org_id,
        org_name=effective_org_name,
        org_type=req.org_type
    )

@router.get("/me")
def get_current_user_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    org = db.query(Organization).filter(Organization.id == user.org_id).first()
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "phone": user.phone,
        "role": user.role,
        "is_verified": user.is_verified,
        "organization": {
            "id": org.id if org else None,
            "name": org.name if org else None,
            "slug": org.slug if org else None,
            "type": org.org_type if org else None
        }
    }
