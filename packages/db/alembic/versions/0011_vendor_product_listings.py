"""Vendor self-service product catalogue listings with brand, pricing, GST, MOQ, and review workflow

Revision ID: 0011_vendor_product_listings
Revises: 0010_vendor_identity_verif
Create Date: 2026-12-03 16:20:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0011_vendor_product_listings"
down_revision: Union[str, None] = "0010_vendor_identity_verif"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "vendor_product_listings" not in tables:
        op.create_table(
            "vendor_product_listings",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("vendor_id", sa.String(length=32), sa.ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False),
            sa.Column("material_id", sa.String(length=32), sa.ForeignKey("materials.id", ondelete="SET NULL"), nullable=True),
            sa.Column("product_name", sa.String(length=255), nullable=False),
            sa.Column("brand", sa.String(length=150), nullable=True),
            sa.Column("specification", sa.Text(), nullable=True),
            sa.Column("unit", sa.String(length=50), nullable=False, server_default="Unit"),
            sa.Column("unit_price_paise", sa.BigInteger(), nullable=True),
            sa.Column("gst_rate_bps", sa.Integer(), nullable=True),
            sa.Column("gst_included", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("availability_status", sa.String(length=50), nullable=False, server_default="in_stock"),
            sa.Column("min_order_qty", sa.Integer(), nullable=True),
            sa.Column("delivery_locations", sa.Text(), nullable=True),
            sa.Column("listing_status", sa.String(length=50), nullable=False, server_default="pending_review"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("reviewed_by", sa.String(length=32), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
            sa.Column("review_notes", sa.Text(), nullable=True),
            sa.Column("import_batch_id", sa.String(length=32), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_vendor_product_listings_vendor_id", "vendor_product_listings", ["vendor_id"])
        op.create_index("ix_vendor_product_listings_material_id", "vendor_product_listings", ["material_id"])
        op.create_index("ix_vendor_product_listings_listing_status", "vendor_product_listings", ["listing_status"])
        op.create_index("ix_vendor_product_listings_import_batch_id", "vendor_product_listings", ["import_batch_id"])
        op.create_index("ix_vpl_vendor_active", "vendor_product_listings", ["vendor_id", "is_active"])
        op.create_index("ix_vpl_material_status", "vendor_product_listings", ["material_id", "listing_status"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "vendor_product_listings" in tables:
        for idx_name in (
            "ix_vpl_material_status",
            "ix_vpl_vendor_active",
            "ix_vendor_product_listings_import_batch_id",
            "ix_vendor_product_listings_listing_status",
            "ix_vendor_product_listings_material_id",
            "ix_vendor_product_listings_vendor_id",
        ):
            try:
                op.drop_index(idx_name, table_name="vendor_product_listings")
            except Exception:
                pass
        op.drop_table("vendor_product_listings")
