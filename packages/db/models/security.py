from sqlalchemy import Column, String, Integer, DateTime, ForeignKey, Text, Index
from packages.db.models.base import Base, TimestampMixin, generate_ulid


class PasswordResetToken(Base, TimestampMixin):
    __tablename__ = "password_reset_tokens"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("prt"))
    user_id = Column(String(32), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False, index=True)
    used_at = Column(DateTime, nullable=True)
    requested_ip = Column(String(64), nullable=True)
    delivery_status = Column(String(32), nullable=False, default="mock_sent")


class AdminTwoFactorChallenge(Base, TimestampMixin):
    __tablename__ = "admin_2fa_challenges"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("a2f"))
    user_id = Column(String(32), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    code_hash = Column(String(128), nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    max_attempts = Column(Integer, nullable=False, default=5)
    expires_at = Column(DateTime, nullable=False, index=True)
    consumed_at = Column(DateTime, nullable=True)
    delivery_status = Column(String(32), nullable=False, default="mock_sent")


class VendorContactEnquiry(Base, TimestampMixin):
    __tablename__ = "vendor_contact_enquiries"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("enq"))
    vendor_id = Column(String(32), ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False, index=True)
    org_id = Column(String(32), nullable=True, index=True)
    user_id = Column(String(32), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    source = Column(String(50), nullable=False, default="builder_enquiry")
    notes = Column(Text, nullable=True)

    __table_args__ = (
        Index("ix_vendor_enquiry_vendor_org", "vendor_id", "org_id"),
    )
