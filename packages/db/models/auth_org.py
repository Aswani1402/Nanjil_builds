from sqlalchemy import Column, String, Boolean, ForeignKey, Text, Integer, BigInteger
from sqlalchemy.orm import relationship
from packages.db.models.base import Base, TimestampMixin, generate_ulid

class Organization(Base, TimestampMixin):
    __tablename__ = "organizations"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("org"))
    name = Column(String(255), nullable=False)
    slug = Column(String(255), unique=True, nullable=False, index=True)
    org_type = Column(String(50), default="builder", nullable=False) # builder, vendor, admin
    is_active = Column(Boolean, default=True, nullable=False)
    # Builder-configurable procurement approval policy (integer paise).
    auto_approve_under_paise = Column(BigInteger, default=5000000, server_default="5000000", nullable=False)
    second_approval_above_paise = Column(BigInteger, default=50000000, server_default="50000000", nullable=False)

    users = relationship("User", back_populates="organization", cascade="all, delete-orphan")
    projects = relationship("Project", back_populates="organization")

class User(Base, TimestampMixin):
    __tablename__ = "users"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("usr"))
    org_id = Column(String(32), ForeignKey("organizations.id"), nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    phone = Column(String(50), nullable=True)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(String(50), default="buyer", nullable=False) # admin, buyer, approver, vendor_admin, viewer
    is_active = Column(Boolean, default=True, nullable=False)
    is_verified = Column(Boolean, default=False, nullable=False)
    # Bumped on logout / password change / account disable to invalidate outstanding JWTs.
    token_version = Column(Integer, default=0, nullable=False)

    organization = relationship("Organization", back_populates="users")

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("aud"))
    org_id = Column(String(32), nullable=True, index=True)
    user_id = Column(String(32), nullable=True, index=True)
    action = Column(String(100), nullable=False, index=True)
    entity_type = Column(String(100), nullable=False, index=True)
    entity_id = Column(String(64), nullable=False, index=True)
    details = Column(Text, nullable=True) # JSON string
    ip_address = Column(String(50), nullable=True)
    created_at = Column(TimestampMixin.created_at.type, default=TimestampMixin.created_at.default, nullable=False)
