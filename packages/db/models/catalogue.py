from sqlalchemy import Column, String, ForeignKey, Text, Index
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
    name = Column(String(255), nullable=False, index=True)
    spec = Column(Text, nullable=True)
    unit = Column(String(50), default="Unit", nullable=False)

    category = relationship("Category", back_populates="materials")
    subcategory = relationship("Subcategory", back_populates="materials")

    __table_args__ = (
        Index("ix_mat_subcat_name", "subcategory_id", "name"),
    )
