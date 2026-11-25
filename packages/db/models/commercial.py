from sqlalchemy import Column, String, BigInteger, Integer, ForeignKey, Text, Date, Index
from sqlalchemy.orm import relationship
from packages.db.models.base import Base, TimestampMixin, generate_ulid

class Quote(Base, TimestampMixin):
    __tablename__ = "quotes"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("qte"))
    rfq_id = Column(String(32), ForeignKey("rfqs.id"), nullable=False, index=True)
    vendor_id = Column(String(32), ForeignKey("vendors.id"), nullable=False, index=True)
    quote_number = Column(String(100), unique=True, nullable=False, index=True)
    status = Column(String(50), default="submitted", nullable=False) # draft, submitted, awarded, rejected
    
    # Financial fields in integer paise
    subtotal_paise = Column(BigInteger, default=0, nullable=False)
    tax_paise = Column(BigInteger, default=0, nullable=False)
    delivery_paise = Column(BigInteger, default=0, nullable=False)
    total_paise = Column(BigInteger, default=0, nullable=False)

    valid_until = Column(Date, nullable=True)
    payment_terms = Column(String(255), nullable=True)
    notes = Column(Text, nullable=True)

    rfq = relationship("RFQ", back_populates="quotes")
    vendor = relationship("Vendor")
    line_items = relationship("QuoteLineItem", back_populates="quote", cascade="all, delete-orphan")

class QuoteLineItem(Base):
    __tablename__ = "quote_line_items"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("qli"))
    quote_id = Column(String(32), ForeignKey("quotes.id"), nullable=False, index=True)
    requirement_line_item_id = Column(String(32), ForeignKey("requirement_line_items.id"), nullable=True, index=True)
    material_name = Column(String(255), nullable=False)
    quantity = Column(BigInteger, default=1, nullable=False)
    unit = Column(String(50), default="Unit", nullable=False)
    
    # Financial calculation fields (Integer paise)
    unit_price_paise = Column(BigInteger, default=0, nullable=False)
    tax_rate_bps = Column(Integer, default=0, nullable=False) # e.g. 0, 500, 1200, 1800, 2800 basis points
    tax_basis_paise = Column(BigInteger, default=0, nullable=False) # Taxable value
    tax_source = Column(String(100), default="vendor_declared", nullable=False) # vendor_declared, exempt, zero_rated, custom
    tax_notes = Column(Text, nullable=True)
    tax_paise = Column(BigInteger, default=0, nullable=False)
    total_paise = Column(BigInteger, default=0, nullable=False)

    quote = relationship("Quote", back_populates="line_items")

class PurchaseOrder(Base, TimestampMixin):
    __tablename__ = "purchase_orders"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("po"))
    org_id = Column(String(32), ForeignKey("organizations.id"), nullable=False, index=True)
    project_id = Column(String(32), ForeignKey("projects.id"), nullable=False, index=True)
    rfq_id = Column(String(32), ForeignKey("rfqs.id"), nullable=False, index=True)
    quote_id = Column(String(32), ForeignKey("quotes.id"), nullable=False, index=True)
    vendor_id = Column(String(32), ForeignKey("vendors.id"), nullable=False, index=True)
    po_number = Column(String(100), unique=True, nullable=False, index=True)
    status = Column(String(50), default="issued", nullable=False) # issued, acknowledged, part_delivered, delivered, cancelled

    # Financial fields in integer paise
    subtotal_paise = Column(BigInteger, default=0, nullable=False)
    tax_paise = Column(BigInteger, default=0, nullable=False)
    delivery_paise = Column(BigInteger, default=0, nullable=False)
    total_paise = Column(BigInteger, default=0, nullable=False)

    delivery_date = Column(Date, nullable=True)
    delivery_address = Column(Text, nullable=False)
    payment_terms = Column(String(255), nullable=True)
    notes = Column(Text, nullable=True)
    pdf_url = Column(String(500), nullable=True)
    created_by = Column(String(32), ForeignKey("users.id"), nullable=False)

    vendor = relationship("Vendor")
    items = relationship("PurchaseOrderItem", back_populates="purchase_order", cascade="all, delete-orphan")

class PurchaseOrderItem(Base):
    __tablename__ = "purchase_order_items"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("poi"))
    purchase_order_id = Column(String(32), ForeignKey("purchase_orders.id"), nullable=False, index=True)
    quote_line_item_id = Column(String(32), nullable=True)
    material_name = Column(String(255), nullable=False)
    quantity = Column(BigInteger, default=1, nullable=False)
    unit = Column(String(50), default="Unit", nullable=False)
    unit_price_paise = Column(BigInteger, default=0, nullable=False)
    tax_rate_bps = Column(Integer, default=0, nullable=False)
    tax_basis_paise = Column(BigInteger, default=0, nullable=False)
    tax_source = Column(String(100), default="vendor_declared", nullable=False)
    tax_notes = Column(Text, nullable=True)
    tax_paise = Column(BigInteger, default=0, nullable=False)
    total_paise = Column(BigInteger, default=0, nullable=False)

    purchase_order = relationship("PurchaseOrder", back_populates="items")
