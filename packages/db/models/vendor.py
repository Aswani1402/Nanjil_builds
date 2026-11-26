from sqlalchemy import Column, String, Boolean, ForeignKey, Text, Index
from sqlalchemy.orm import relationship
from packages.db.models.base import Base, TimestampMixin, generate_ulid

class Vendor(Base, TimestampMixin):
    __tablename__ = "vendors"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("vnd"))
    org_id = Column(String(32), ForeignKey("organizations.id"), nullable=True, index=True)
    name = Column(String(255), nullable=False, index=True)
    phone = Column(String(100), nullable=False)
    contact_person = Column(String(255), nullable=True)
    address = Column(Text, nullable=True)
    raw_town = Column(String(100), nullable=True)
    town = Column(String(100), nullable=False, index=True)
    pincode = Column(String(20), nullable=False, index=True)
    district = Column(String(100), default="Kanyakumari", nullable=False)
    state = Column(String(100), default="Tamil Nadu", nullable=False)
    products_summary = Column(Text, nullable=True)
    source_url = Column(String(500), nullable=True)
    verification_status = Column(String(50), default="unverified", nullable=False) # unverified, pending, verified, rejected
    is_verified = Column(Boolean, default=False, nullable=False)
    whatsapp_opt_in = Column(Boolean, default=False, nullable=False)

    categories = relationship("VendorCategoryMapping", back_populates="vendor", cascade="all, delete-orphan")
    aliases = relationship("VendorAlias", back_populates="vendor", cascade="all, delete-orphan")
    verifications = relationship("VendorVerification", back_populates="vendor", cascade="all, delete-orphan")

class VendorAlias(Base, TimestampMixin):
    __tablename__ = "vendor_aliases"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("vna"))
    vendor_id = Column(String(32), ForeignKey("vendors.id"), nullable=False, index=True)
    vendor_name = Column(String(255), nullable=False, index=True)
    alias_target = Column(String(255), nullable=False) # Cross-reference alias string e.g. "MEP & Building Services / Electrical cables..."
    category_name = Column(String(255), nullable=True) # Source category
    subcategory_name = Column(String(255), nullable=True) # Source subcategory

    vendor = relationship("Vendor", back_populates="aliases")

    __table_args__ = (
        Index("ix_vna_vendor_target", "vendor_id", "alias_target"),
    )

class VendorCategoryMapping(Base):
    __tablename__ = "vendor_categories"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("vcm"))
    vendor_id = Column(String(32), ForeignKey("vendors.id"), nullable=False, index=True)
    category_name = Column(String(255), nullable=False, index=True)
    subcategory_name = Column(String(255), nullable=False, index=True)

    vendor = relationship("Vendor", back_populates="categories")

    __table_args__ = (
        Index("ix_vcm_vendor_subcat", "vendor_id", "subcategory_name", unique=True),
    )

class VendorVerification(Base, TimestampMixin):
    __tablename__ = "vendor_verifications"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("vvr"))
    vendor_id = Column(String(32), ForeignKey("vendors.id"), nullable=False, index=True)
    status = Column(String(50), default="pending", nullable=False) # pending, approved, rejected
    document_type = Column(String(100), nullable=True) # gst_cert, trade_license, electricity_bill
    document_url = Column(String(500), nullable=True)
    reviewed_by = Column(String(32), nullable=True) # user_id
    reviewer_notes = Column(Text, nullable=True)

    vendor = relationship("Vendor", back_populates="verifications")
