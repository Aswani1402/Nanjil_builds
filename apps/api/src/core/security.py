import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Optional
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from apps.api.src.core.config import settings
from packages.db.session import get_db
from packages.db.models import User, Organization, AuditLog

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/login")

INSECURE_PLACEHOLDER_SECRETS = {
    "nanjilbuilds_super_secure_secret_key_kanyakumari_2026",
    "changeme",
    "secret",
    "test-secret",
    "default-secret",
}


class SigningConfigError(RuntimeError):
    pass


# --- In-process login throttling (per worker; defence-in-depth, no external store) ---
_LOGIN_WINDOW_SECONDS = 15 * 60
_LOGIN_MAX_ATTEMPTS = 8
_login_attempts: dict[str, deque] = defaultdict(deque)
_login_lock = threading.Lock()


def _rate_key(identifier: str) -> str:
    return (identifier or "anonymous").strip().lower()[:200]


def check_login_rate_limit(identifier: str) -> None:
    """Raise HTTP 429 once the identifier has exceeded the failure budget."""
    now = time.time()
    key = _rate_key(identifier)
    with _login_lock:
        bucket = _login_attempts[key]
        while bucket and (now - bucket[0]) > _LOGIN_WINDOW_SECONDS:
            bucket.popleft()
        if len(bucket) >= _LOGIN_MAX_ATTEMPTS:
            retry_after = int(_LOGIN_WINDOW_SECONDS - (now - bucket[0])) + 1
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed sign-in attempts. Please try again later.",
                headers={"Retry-After": str(max(1, retry_after))},
            )


def register_login_failure(identifier: str) -> None:
    now = time.time()
    key = _rate_key(identifier)
    with _login_lock:
        _login_attempts[key].append(now)


def clear_login_failures(identifier: str) -> None:
    with _login_lock:
        _login_attempts.pop(_rate_key(identifier), None)


def token_version_matches(user, payload: dict) -> bool:
    """A token is valid only for the user token_version it was minted against."""
    try:
        claim = int(payload.get("tv", 0) or 0)
    except (TypeError, ValueError):
        return False
    return int(getattr(user, "token_version", 0) or 0) == claim


def bump_token_version(db, user) -> int:
    """Invalidate every outstanding JWT for the user. Returns the new version."""
    user.token_version = int(getattr(user, "token_version", 0) or 0) + 1
    db.commit()
    db.refresh(user)
    return int(user.token_version)


def _validate_secret(raw: Optional[str], label: str) -> str:
    val = (raw or "").strip()
    if not val or len(val) < 16 or val in INSECURE_PLACEHOLDER_SECRETS:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"{label} is not properly configured on the server.",
        )
    return val


def get_jwt_signing_secret() -> str:
    raw = os.getenv("JWT_SECRET_KEY") or os.getenv("SECRET_KEY") or settings.SECRET_KEY
    return _validate_secret(raw, "Session signing secret")


def get_vendor_invite_signing_key() -> bytes:
    dedicated = (os.getenv("RFQ_INVITE_SECRET") or settings.RFQ_INVITE_SECRET or "").strip()
    if dedicated:
        return _validate_secret(dedicated, "RFQ invite signing secret").encode("utf-8")
    base = get_jwt_signing_secret().encode("utf-8")
    return hmac.new(base, b"nanjilbuilds:rfq_vendor_invite:v1", hashlib.sha256).digest()


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    pad = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + pad)


def create_vendor_invite_token(rfq_id: str, vendor_id: str, ttl_seconds: int = 60 * 60 * 24 * 30) -> str:
    key = get_vendor_invite_signing_key()
    now = int(datetime.now(timezone.utc).timestamp())
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload = _b64url(
        json.dumps(
            {
                "kind": "vendor_invite",
                "rfq_id": rfq_id,
                "vendor_id": vendor_id,
                "iat": now,
                "exp": now + ttl_seconds,
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    segment = f"{header}.{payload}"
    sig = _b64url(hmac.new(key, segment.encode("utf-8"), hashlib.sha256).digest())
    return f"{segment}.{sig}"


def verify_vendor_invite_token(token: str, expected_rfq_id: Optional[str] = None) -> Optional[dict]:
    key = get_vendor_invite_signing_key()
    parts = (token or "").split(".")
    if len(parts) != 3:
        return None
    segment = f"{parts[0]}.{parts[1]}"
    expected = _b64url(hmac.new(key, segment.encode("utf-8"), hashlib.sha256).digest())
    if not hmac.compare_digest(expected, parts[2]):
        return None
    try:
        payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
        if not payload or payload.get("kind") != "vendor_invite":
            return None
        exp = payload.get("exp")
        if exp is not None and datetime.now(timezone.utc).timestamp() > float(exp):
            return None
        if not payload.get("rfq_id") or not payload.get("vendor_id"):
            return None
        if expected_rfq_id and payload.get("rfq_id") != expected_rfq_id:
            return None
        return {"rfq_id": str(payload["rfq_id"]), "vendor_id": str(payload["vendor_id"])}
    except Exception:
        return None


def get_optional_current_user(request: Request, db: Session = Depends(get_db)) -> Optional[User]:
    auth_header = request.headers.get("authorization") or ""
    if not auth_header.lower().startswith("bearer "):
        return None
    token = auth_header[7:].strip()
    if not token:
        return None
    secret = get_jwt_signing_secret()
    try:
        payload = jwt.decode(token, secret, algorithms=[settings.ALGORITHM])
        user_id: Optional[str] = payload.get("sub")
        if not user_id:
            return None
    except jwt.PyJWTError:
        return None
    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
    if user is None or not token_version_matches(user, payload):
        return None
    return user

def hash_password(password: str) -> str:
    """Secure PBKDF2-HMAC-SHA256 with 600,000 iterations (OWASP standard, salted)"""
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 600_000)
    return f"pbkdf2:sha256:600000${salt}${dk.hex()}"

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies both modern PBKDF2 hashes and legacy plain SHA-256 hashes with constant-time comparison"""
    if hashed_password.startswith("pbkdf2:sha256:"):
        parts = hashed_password.split("$")
        if len(parts) == 3:
            _, salt, expected_hash = parts
            dk = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt.encode("utf-8"), 600_000)
            return hmac.compare_digest(dk.hex(), expected_hash)
    # Backward compatibility fallback for existing plain SHA-256 hashes
    legacy_hash = hashlib.sha256(plain_password.encode("utf-8")).hexdigest()
    return hmac.compare_digest(legacy_hash, hashed_password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    secret = get_jwt_signing_secret()
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, secret, algorithm=settings.ALGORITHM)

def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    secret = get_jwt_signing_secret()
    try:
        payload = jwt.decode(token, secret, algorithms=[settings.ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except jwt.PyJWTError:
        raise credentials_exception

    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
    if user is None or not token_version_matches(user, payload):
        raise credentials_exception
    return user

def require_roles(*allowed_roles):
    """Role-based access control dependency"""
    def role_checker(current_user: User = Depends(get_current_user)):
        if current_user.role not in allowed_roles and current_user.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Operation not permitted for role: {current_user.role}"
            )
        return current_user
    return role_checker

def log_audit_event(
    db: Session,
    action: str,
    entity_type: str,
    entity_id: str,
    user: Optional[User] = None,
    org_id: Optional[str] = None,
    details: Optional[dict] = None
):
    audit_entry = AuditLog(
        org_id=org_id or (user.org_id if user else None),
        user_id=user.id if user else None,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=json.dumps(details or {}),
        ip_address="127.0.0.1"
    )
    db.add(audit_entry)
    db.commit()
