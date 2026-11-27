from sqlalchemy import Column, String, Boolean, ForeignKey, Text, Index
from packages.db.models.base import Base, TimestampMixin, generate_ulid

class IntegrationCredential(Base, TimestampMixin):
    __tablename__ = "integration_credentials"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("inc"))
    org_id = Column(String(32), ForeignKey("organizations.id"), nullable=False, index=True)
    integration_name = Column(String(50), default="amal", nullable=False) # e.g. "amal"
    client_id = Column(String(100), unique=True, nullable=False, index=True) # e.g. "amal_key_kbuild_01"
    secret_key = Column(String(255), nullable=False) # Shared HMAC secret
    is_active = Column(Boolean, default=True, nullable=False)

    __table_args__ = (
        Index("ix_inc_org_integration", "org_id", "integration_name"),
    )

class AmalSyncLog(Base, TimestampMixin):
    __tablename__ = "amal_sync_logs"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("aml"))
    org_id = Column(String(32), ForeignKey("organizations.id"), nullable=True, index=True)
    external_indent_id = Column(String(100), nullable=False, index=True)
    status = Column(String(50), default="received", nullable=False) # received, processed, failed
    requirement_id = Column(String(32), ForeignKey("requirements.id"), nullable=True, index=True)
    request_payload = Column(Text, nullable=False)
    response_payload = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)

    __table_args__ = (
        Index("ix_amal_sync_org_external", "org_id", "external_indent_id"),
    )

class NotificationLog(Base, TimestampMixin):
    __tablename__ = "notification_logs"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("not"))
    channel = Column(String(50), default="whatsapp", nullable=False) # whatsapp, in_app, email
    recipient = Column(String(100), nullable=False, index=True)
    template_name = Column(String(100), nullable=False)
    status = Column(String(50), default="sent", nullable=False) # pending, sent, delivered, failed
    payload = Column(Text, nullable=False)
