import sqlalchemy as sa
from sqlalchemy import Boolean, Column, String, Integer, ForeignKey, Text, Index
from sqlalchemy.orm import relationship
from packages.db.models.base import Base, TimestampMixin, generate_ulid

class Category(Base, TimestampMixin):
    __tablename__ = "material_categories"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("cat"))
    name = Column(String(255), unique=True, nullable=False)
    slug = Column(String(255), unique=True, nullable=False, index=True)

    subcategories = relationship("Subcategory", back_populates="category", cascade="all, delete-orphan")
    materials = relationship("Material", back_populates="category")

class Subcategory(Base, TimestampMixin):
    __tablename__ = "material_subcategories"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("sub"))
    category_id = Column(String(32), ForeignKey("material_categories.id"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    slug = Column(String(255), nullable=False, index=True)

    category = relationship("Category", back_populates="subcategories")
    materials = relationship("Material", back_populates="subcategory", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_subcat_category_name", "category_id", "name", unique=True),
    )

class Material(Base, TimestampMixin):
    __tablename__ = "materials"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("mat"))
    category_id = Column(String(32), ForeignKey("material_categories.id"), nullable=False, index=True)
    subcategory_id = Column(String(32), ForeignKey("material_subcategories.id"), nullable=False, index=True)
    material_code = Column(String(64), unique=True, nullable=True, index=True)
    name = Column(String(255), nullable=False, index=True)
    spec = Column(Text, nullable=True)
    grade_variant = Column(String(255), nullable=True)
    unit = Column(String(50), default="Unit", nullable=False)
    is_active = Column(Boolean, default=True, server_default=sa.true(), nullable=False)

    category = relationship("Category", back_populates="materials")
    subcategory = relationship("Subcategory", back_populates="materials")
    aliases = relationship("MaterialAlias", back_populates="material", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_mat_subcat_name", "subcategory_id", "name"),
    )


class MaterialAlias(Base, TimestampMixin):
    __tablename__ = "material_aliases"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("mal"))
    material_id = Column(String(32), ForeignKey("materials.id", ondelete="CASCADE"), nullable=False, index=True)
    alias_name = Column(String(255), nullable=False, index=True)
    locale = Column(String(16), default="en", nullable=False)

    material = relationship("Material", back_populates="aliases")

    __table_args__ = (
        Index("ix_material_aliases_mat_alias", "material_id", "alias_name", unique=True),
    )


class ServiceCategory(Base, TimestampMixin):
    __tablename__ = "service_categories"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("scat"))
    name = Column(String(255), unique=True, nullable=False)
    slug = Column(String(255), unique=True, nullable=False, index=True)
    description = Column(Text, nullable=True)
    sort_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, server_default=sa.true(), nullable=False)

    services = relationship("Service", back_populates="service_category", cascade="all, delete-orphan")


class Service(Base, TimestampMixin):
    __tablename__ = "services"

    id = Column(String(32), primary_key=True, default=lambda: generate_ulid("svc"))
    service_category_id = Column(String(32), ForeignKey("service_categories.id"), nullable=False, index=True)
    service_code = Column(String(64), unique=True, nullable=True, index=True)
    name = Column(String(255), nullable=False, index=True)
    slug = Column(String(255), nullable=False, index=True)
    provider_type = Column(String(50), default="service_provider", nullable=False) # service_provider | equipment_rental
    description = Column(Text, nullable=True)
    pricing_unit = Column(String(50), default="Job", nullable=False) # Hour | Day | Shift | Sq.Ft | Trip | Sample | Job | Contract
    rfq_details_prompt = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, server_default=sa.true(), nullable=False)

    service_category = relationship("ServiceCategory", back_populates="services")

    __table_args__ = (
        Index("ix_svc_cat_name", "service_category_id", "name", unique=True),
    )
