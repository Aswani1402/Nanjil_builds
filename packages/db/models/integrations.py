from sqlalchemy import Column, String, ForeignKey, Text, Index
from packages.db.models.base import Base, TimestampMixin, generate_ulid

class AmalSyncLog(Base, TimestampMixin):
    __tablename__ = "amal_sync_logs"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("aml"))
    external_indent_id = Column(String(100), nullable=False, index=True)
    status = Column(String(50), default="received", nullable=False) # received, processed, failed
    requirement_id = Column(String(32), ForeignKey("requirements.id"), nullable=True, index=True)
    request_payload = Column(Text, nullable=False)
    response_payload = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)

class NotificationLog(Base, TimestampMixin):
    __tablename__ = "notification_logs"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("not"))
    channel = Column(String(50), default="whatsapp", nullable=False) # whatsapp, in_app, email
    recipient = Column(String(100), nullable=False, index=True)
    template_name = Column(String(100), nullable=False)
    status = Column(String(50), default="sent", nullable=False) # pending, sent, delivered, failed
    payload = Column(Text, nullable=False)
