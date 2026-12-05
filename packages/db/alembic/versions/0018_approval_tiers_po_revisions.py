"""Builder approval tiers, PO approvals and controlled PO revisions

Revision ID: 0018_approval_tiers_po_revisions
Revises: 0017_security_hardening
Create Date: 2026-12-04 07:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0018_approval_tiers_po_revisions"
down_revision: Union[str, None] = "0017_security_hardening"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "organizations" in tables:
        cols = {c["name"] for c in inspector.get_columns("organizations")}
        with op.batch_alter_table("organizations") as batch_op:
            if "auto_approve_under_paise" not in cols:
                batch_op.add_column(sa.Column("auto_approve_under_paise", sa.BigInteger(), nullable=False, server_default="5000000"))
            if "second_approval_above_paise" not in cols:
                batch_op.add_column(sa.Column("second_approval_above_paise", sa.BigInteger(), nullable=False, server_default="50000000"))

    if "purchase_orders" in tables:
        cols = {c["name"] for c in inspector.get_columns("purchase_orders")}
        with op.batch_alter_table("purchase_orders") as batch_op:
            if "approval_status" not in cols:
                batch_op.add_column(sa.Column("approval_status", sa.String(length=32), nullable=False, server_default="not_required"))
            if "required_approvals" not in cols:
                batch_op.add_column(sa.Column("required_approvals", sa.Integer(), nullable=False, server_default="0"))
            if "revision" not in cols:
                batch_op.add_column(sa.Column("revision", sa.Integer(), nullable=False, server_default="1"))

    if "purchase_order_approvals" not in tables:
        op.create_table(
            "purchase_order_approvals",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("purchase_order_id", sa.String(length=32), sa.ForeignKey("purchase_orders.id", ondelete="CASCADE"), nullable=False),
            sa.Column("approver_user_id", sa.String(length=32), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("approval_level", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("decision", sa.String(length=20), nullable=False, server_default="approved"),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_purchase_order_approvals_purchase_order_id", "purchase_order_approvals", ["purchase_order_id"])
        op.create_index("ix_purchase_order_approvals_approver_user_id", "purchase_order_approvals", ["approver_user_id"])
        op.create_index("uq_po_approval_user", "purchase_order_approvals", ["purchase_order_id", "approver_user_id"], unique=True)

    if "purchase_order_revisions" not in tables:
        op.create_table(
            "purchase_order_revisions",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("purchase_order_id", sa.String(length=32), sa.ForeignKey("purchase_orders.id", ondelete="CASCADE"), nullable=False),
            sa.Column("revision_number", sa.Integer(), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="approved"),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("snapshot_json", sa.Text(), nullable=False),
            sa.Column("created_by", sa.String(length=32), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("approved_by", sa.String(length=32), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_purchase_order_revisions_purchase_order_id", "purchase_order_revisions", ["purchase_order_id"])
        op.create_index("uq_po_revision_number", "purchase_order_revisions", ["purchase_order_id", "revision_number"], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "purchase_order_revisions" in tables:
        op.drop_table("purchase_order_revisions")
    if "purchase_order_approvals" in tables:
        op.drop_table("purchase_order_approvals")

    if "purchase_orders" in tables:
        cols = {c["name"] for c in inspector.get_columns("purchase_orders")}
        with op.batch_alter_table("purchase_orders") as batch_op:
            if "revision" in cols:
                batch_op.drop_column("revision")
            if "required_approvals" in cols:
                batch_op.drop_column("required_approvals")
            if "approval_status" in cols:
                batch_op.drop_column("approval_status")

    if "organizations" in tables:
        cols = {c["name"] for c in inspector.get_columns("organizations")}
        with op.batch_alter_table("organizations") as batch_op:
            if "second_approval_above_paise" in cols:
                batch_op.drop_column("second_approval_above_paise")
            if "auto_approve_under_paise" in cols:
                batch_op.drop_column("auto_approve_under_paise")
