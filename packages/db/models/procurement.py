from datetime import datetime, timezone
from sqlalchemy import Column, String, BigInteger, ForeignKey, Text, Date, Index, DateTime
from sqlalchemy.orm import relationship
from packages.db.models.base import Base, TimestampMixin, generate_ulid

class Project(Base, TimestampMixin):
    __tablename__ = "projects"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("prj"))
    org_id = Column(String(32), ForeignKey("organizations.id"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    project_code = Column(String(100), unique=True, nullable=False, index=True)
    site_address = Column(Text, nullable=False)
    town = Column(String(100), default="Nagercoil", nullable=False)
    pincode = Column(String(20), default="629001", nullable=False)
    budget_paise = Column(BigInteger, default=0, nullable=False)
    status = Column(String(50), default="active", nullable=False) # active, completed, on_hold

    organization = relationship("Organization", back_populates="projects")
    requirements = relationship("Requirement", back_populates="project", cascade="all, delete-orphan")

class Requirement(Base, TimestampMixin):
    __tablename__ = "requirements"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("req"))
    requirement_code = Column(String(100), unique=True, nullable=True, index=True)
    org_id = Column(String(32), ForeignKey("organizations.id"), nullable=False, index=True)
    project_id = Column(String(32), ForeignKey("projects.id"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    source = Column(String(50), default="portal", nullable=False) # portal, amal
    external_id = Column(String(100), nullable=True, index=True) # e.g. Amal indent ID
    status = Column(String(50), default="draft", nullable=False) # draft, submitted, rfq_created, quoted, awarded, closed
    delivery_address = Column(Text, nullable=False)
    delivery_date = Column(Date, nullable=True)
    created_by = Column(String(32), ForeignKey("users.id"), nullable=False)

    project = relationship("Project", back_populates="requirements")
    line_items = relationship("RequirementLineItem", back_populates="requirement", cascade="all, delete-orphan")
    rfqs = relationship("RFQ", back_populates="requirement", cascade="all, delete-orphan")

class RequirementLineItem(Base):
    __tablename__ = "requirement_line_items"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("rli"))
    requirement_id = Column(String(32), ForeignKey("requirements.id"), nullable=False, index=True)
    material_id = Column(String(32), ForeignKey("materials.id"), nullable=True, index=True)
    material_name = Column(String(255), nullable=False)
    subcategory_name = Column(String(255), nullable=False)
    quantity = Column(BigInteger, default=1, nullable=False)
    unit = Column(String(50), default="Unit", nullable=False)
    target_price_paise = Column(BigInteger, nullable=True)
    spec_notes = Column(Text, nullable=True)

    requirement = relationship("Requirement", back_populates="line_items")

class RFQ(Base, TimestampMixin):
    __tablename__ = "rfqs"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("rfq"))
    org_id = Column(String(32), ForeignKey("organizations.id"), nullable=False, index=True)
    requirement_id = Column(String(32), ForeignKey("requirements.id"), nullable=False, index=True)
    rfq_number = Column(String(100), unique=True, nullable=False, index=True)
    title = Column(String(255), nullable=True)
    status = Column(String(50), default="open", nullable=False) # open, closed, awarded, cancelled
    submission_deadline = Column(Date, nullable=True)
    delivery_address = Column(Text, nullable=True)
    instructions = Column(Text, nullable=True)

    requirement = relationship("Requirement", back_populates="rfqs")
    line_items = relationship("RFQLineItem", back_populates="rfq", cascade="all, delete-orphan")
    invitations = relationship("RFQVendorInvitation", back_populates="rfq", cascade="all, delete-orphan")
    quotes = relationship("Quote", back_populates="rfq", cascade="all, delete-orphan")

class RFQLineItem(Base):
    __tablename__ = "rfq_line_items"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("rfqi"))
    rfq_id = Column(String(32), ForeignKey("rfqs.id"), nullable=False, index=True)
    requirement_line_item_id = Column(String(32), ForeignKey("requirement_line_items.id"), nullable=False, index=True)

    rfq = relationship("RFQ", back_populates="line_items")
    requirement_line_item = relationship("RequirementLineItem")

    __table_args__ = (
        Index("ix_rfqi_rfq_line_item", "rfq_id", "requirement_line_item_id", unique=True),
        Index("ix_rfqi_line_item", "requirement_line_item_id"),
    )

class RFQVendorInvitation(Base, TimestampMixin):
    __tablename__ = "rfq_vendor_invitations"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("rvi"))
    rfq_id = Column(String(32), ForeignKey("rfqs.id"), nullable=False, index=True)
    vendor_id = Column(String(32), ForeignKey("vendors.id"), nullable=False, index=True)
    status = Column(String(50), default="invited", nullable=False) # invited, viewed, quoted, declined

    rfq = relationship("RFQ", back_populates="invitations")
    vendor = relationship("Vendor")

    __table_args__ = (
        Index("ix_rvi_rfq_vendor", "rfq_id", "vendor_id", unique=True),
    )

class ActiveRFQLineItemClaim(Base):
    """
    Durable, database-level atomic claim registry.
    Enforces a strict PRIMARY KEY (unique) constraint on requirement_line_item_id.
    Prevents race conditions across distributed multi-worker processes or serverless functions
    attempting to create simultaneous open RFQs for the same requirement line item.
    """
    __tablename__ = "active_rfq_line_item_claims"

    requirement_line_item_id = Column(
        String(32),
        ForeignKey("requirement_line_items.id", ondelete="CASCADE"),
        primary_key=True,
        index=True
    )
    rfq_id = Column(
        String(32),
        ForeignKey("rfqs.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

