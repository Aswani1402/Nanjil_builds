"""Service RFQ fields (requirement_type, kind, duration, capacity/workers) and RFQ eligibility distribution mode

Revision ID: 0013_service_rfq_eligibility
Revises: 0012_vendor_catalogue_imports
Create Date: 2026-12-03 17:20:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0013_service_rfq_eligibility"
down_revision: Union[str, None] = "0012_vendor_catalogue_imports"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "requirements" in tables:
        cols = {c["name"] for c in inspector.get_columns("requirements")}
        with op.batch_alter_table("requirements") as batch_op:
            if "requirement_type" not in cols:
                batch_op.add_column(sa.Column("requirement_type", sa.String(length=32), nullable=False, server_default="material"))
            if "instructions" not in cols:
                batch_op.add_column(sa.Column("instructions", sa.Text(), nullable=True))

    if "requirement_line_items" in tables:
        cols = {c["name"] for c in inspector.get_columns("requirement_line_items")}
        idxs = {i["name"] for i in inspector.get_indexes("requirement_line_items")}
        with op.batch_alter_table("requirement_line_items") as batch_op:
            if "service_category_id" not in cols:
                batch_op.add_column(sa.Column("service_category_id", sa.String(length=32), nullable=True))
            if "ix_requirement_line_items_service_category_id" not in idxs:
                batch_op.create_index("ix_requirement_line_items_service_category_id", ["service_category_id"], unique=False)
            if "requirement_kind" not in cols:
                batch_op.add_column(sa.Column("requirement_kind", sa.String(length=32), nullable=False, server_default="material"))
            if "duration_text" not in cols:
                batch_op.add_column(sa.Column("duration_text", sa.String(length=150), nullable=True))
            if "capacity_or_workers" not in cols:
                batch_op.add_column(sa.Column("capacity_or_workers", sa.String(length=150), nullable=True))

    if "rfqs" in tables:
        cols = {c["name"] for c in inspector.get_columns("rfqs")}
        with op.batch_alter_table("rfqs") as batch_op:
            if "eligibility_mode" not in cols:
                batch_op.add_column(sa.Column("eligibility_mode", sa.String(length=32), nullable=False, server_default="invite_only"))
            if "eligibility_location" not in cols:
                batch_op.add_column(sa.Column("eligibility_location", sa.String(length=100), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "rfqs" in tables:
        cols = {c["name"] for c in inspector.get_columns("rfqs")}
        with op.batch_alter_table("rfqs") as batch_op:
            if "eligibility_location" in cols:
                batch_op.drop_column("eligibility_location")
            if "eligibility_mode" in cols:
                batch_op.drop_column("eligibility_mode")

    if "requirement_line_items" in tables:
        cols = {c["name"] for c in inspector.get_columns("requirement_line_items")}
        idxs = {i["name"] for i in inspector.get_indexes("requirement_line_items")}
        with op.batch_alter_table("requirement_line_items") as batch_op:
            if "ix_requirement_line_items_service_category_id" in idxs:
                batch_op.drop_index("ix_requirement_line_items_service_category_id")
            if "capacity_or_workers" in cols:
                batch_op.drop_column("capacity_or_workers")
            if "duration_text" in cols:
                batch_op.drop_column("duration_text")
            if "requirement_kind" in cols:
                batch_op.drop_column("requirement_kind")
            if "service_category_id" in cols:
                batch_op.drop_column("service_category_id")

    if "requirements" in tables:
        cols = {c["name"] for c in inspector.get_columns("requirements")}
        with op.batch_alter_table("requirements") as batch_op:
            if "instructions" in cols:
                batch_op.drop_column("instructions")
            if "requirement_type" in cols:
                batch_op.drop_column("requirement_type")
