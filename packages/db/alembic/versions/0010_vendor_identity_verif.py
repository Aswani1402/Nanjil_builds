"""Vendor identity binding, claim auditability, and verification review metadata

Revision ID: 0010_vendor_identity_verif
Revises: 0009_builder_integrations
Create Date: 2026-12-03 16:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0010_vendor_identity_verif"
down_revision: Union[str, None] = "0009_builder_integrations"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "vendors" in tables:
        vnd_cols = {c["name"] for c in inspector.get_columns("vendors")}
        vnd_indexes = {i["name"] for i in inspector.get_indexes("vendors")}
        with op.batch_alter_table("vendors") as batch_op:
            if "claimed_by_user_id" not in vnd_cols:
                batch_op.add_column(sa.Column("claimed_by_user_id", sa.String(length=32), nullable=True))
            if "claimed_at" not in vnd_cols:
                batch_op.add_column(sa.Column("claimed_at", sa.DateTime(), nullable=True))
        if "uq_vendors_org_id" not in vnd_indexes:
            op.create_index("uq_vendors_org_id", "vendors", ["org_id"], unique=True)

    if "vendor_verifications" in tables:
        ver_cols = {c["name"] for c in inspector.get_columns("vendor_verifications")}
        with op.batch_alter_table("vendor_verifications") as batch_op:
            if "requested_by" not in ver_cols:
                batch_op.add_column(sa.Column("requested_by", sa.String(length=32), nullable=True))
            if "reviewed_at" not in ver_cols:
                batch_op.add_column(sa.Column("reviewed_at", sa.DateTime(), nullable=True))
            if "rejection_reason" not in ver_cols:
                batch_op.add_column(sa.Column("rejection_reason", sa.Text(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "vendor_verifications" in tables:
        ver_cols = {c["name"] for c in inspector.get_columns("vendor_verifications")}
        with op.batch_alter_table("vendor_verifications") as batch_op:
            if "rejection_reason" in ver_cols:
                batch_op.drop_column("rejection_reason")
            if "reviewed_at" in ver_cols:
                batch_op.drop_column("reviewed_at")
            if "requested_by" in ver_cols:
                batch_op.drop_column("requested_by")

    if "vendors" in tables:
        vnd_cols = {c["name"] for c in inspector.get_columns("vendors")}
        vnd_indexes = {i["name"] for i in inspector.get_indexes("vendors")}
        if "uq_vendors_org_id" in vnd_indexes:
            op.drop_index("uq_vendors_org_id", table_name="vendors")
        with op.batch_alter_table("vendors") as batch_op:
            if "claimed_at" in vnd_cols:
                batch_op.drop_column("claimed_at")
            if "claimed_by_user_id" in vnd_cols:
                batch_op.drop_column("claimed_by_user_id")
