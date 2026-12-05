"""Vendor catalogue bulk import batches and row preview/validation tables

Revision ID: 0012_vendor_catalogue_imports
Revises: 0011_vendor_product_listings
Create Date: 2026-12-03 16:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0012_vendor_catalogue_imports"
down_revision: Union[str, None] = "0011_vendor_product_listings"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "vendor_import_batches" not in tables:
        op.create_table(
            "vendor_import_batches",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("vendor_id", sa.String(length=32), sa.ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False),
            sa.Column("uploaded_by_user_id", sa.String(length=32), nullable=True),
            sa.Column("filename", sa.String(length=255), nullable=False),
            sa.Column("file_type", sa.String(length=16), nullable=False),
            sa.Column("file_size_bytes", sa.Integer(), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="preview"),
            sa.Column("total_rows", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("valid_rows", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("invalid_rows", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("confirmed_rows", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("confirmed_at", sa.DateTime(), nullable=True),
            sa.Column("error_summary", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_vendor_import_batches_vendor_id", "vendor_import_batches", ["vendor_id"])
        op.create_index("ix_vendor_import_batches_status", "vendor_import_batches", ["status"])

    if "vendor_import_rows" not in tables:
        op.create_table(
            "vendor_import_rows",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("batch_id", sa.String(length=32), sa.ForeignKey("vendor_import_batches.id", ondelete="CASCADE"), nullable=False),
            sa.Column("row_number", sa.Integer(), nullable=False),
            sa.Column("raw_json", sa.Text(), nullable=False),
            sa.Column("product_name", sa.String(length=255), nullable=True),
            sa.Column("brand", sa.String(length=150), nullable=True),
            sa.Column("specification", sa.Text(), nullable=True),
            sa.Column("unit", sa.String(length=50), nullable=True),
            sa.Column("unit_price_paise", sa.BigInteger(), nullable=True),
            sa.Column("gst_rate_bps", sa.Integer(), nullable=True),
            sa.Column("gst_included", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("availability_status", sa.String(length=50), nullable=False, server_default="in_stock"),
            sa.Column("min_order_qty", sa.Integer(), nullable=True),
            sa.Column("delivery_locations", sa.Text(), nullable=True),
            sa.Column("suggested_material_id", sa.String(length=32), nullable=True),
            sa.Column("suggested_material_name", sa.String(length=255), nullable=True),
            sa.Column("match_confidence", sa.String(length=32), nullable=True),
            sa.Column("duplicate_flag", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("duplicate_reason", sa.String(length=255), nullable=True),
            sa.Column("validation_errors", sa.Text(), nullable=True),
            sa.Column("row_status", sa.String(length=32), nullable=False, server_default="pending"),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_vendor_import_rows_batch_id", "vendor_import_rows", ["batch_id"])
        op.create_index("ix_vendor_import_rows_row_status", "vendor_import_rows", ["row_status"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "vendor_import_rows" in tables:
        for idx_name in ("ix_vendor_import_rows_row_status", "ix_vendor_import_rows_batch_id"):
            try:
                op.drop_index(idx_name, table_name="vendor_import_rows")
            except Exception:
                pass
        op.drop_table("vendor_import_rows")

    if "vendor_import_batches" in tables:
        for idx_name in ("ix_vendor_import_batches_status", "ix_vendor_import_batches_vendor_id"):
            try:
                op.drop_index(idx_name, table_name="vendor_import_batches")
            except Exception:
                pass
        op.drop_table("vendor_import_batches")
