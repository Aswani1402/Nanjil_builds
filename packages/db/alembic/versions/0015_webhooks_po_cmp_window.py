"""Builder webhooks: comparison window config, scheduled comparison jobs, and PO webhook support

Revision ID: 0015_webhooks_po_cmp_window
Revises: 0014_post_proc_grn_inv
Create Date: 2026-12-03 18:35:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0015_webhooks_po_cmp_window"
down_revision: Union[str, None] = "0014_post_proc_grn_inv"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "integrations" in tables:
        cols = {c["name"] for c in inspector.get_columns("integrations")}
        with op.batch_alter_table("integrations") as batch_op:
            if "comparison_window_minutes" not in cols:
                batch_op.add_column(sa.Column("comparison_window_minutes", sa.Integer(), nullable=False, server_default="0"))

    if "webhook_scheduled_jobs" not in tables:
        op.create_table(
            "webhook_scheduled_jobs",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("org_id", sa.String(length=32), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("integration_id", sa.String(length=32), sa.ForeignKey("integrations.id", ondelete="CASCADE"), nullable=False),
            sa.Column("rfq_id", sa.String(length=32), sa.ForeignKey("rfqs.id", ondelete="CASCADE"), nullable=False),
            sa.Column("event_type", sa.String(length=64), nullable=False),
            sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="pending"),
            sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("delivery_ids_json", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_wh_sched_org_id", "webhook_scheduled_jobs", ["org_id"])
        op.create_index("ix_wh_sched_intg_rfq", "webhook_scheduled_jobs", ["integration_id", "rfq_id", "event_type"])
        op.create_index("ix_wh_sched_status_due", "webhook_scheduled_jobs", ["status", "scheduled_for"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "webhook_scheduled_jobs" in tables:
        op.drop_table("webhook_scheduled_jobs")

    if "integrations" in tables:
        cols = {c["name"] for c in inspector.get_columns("integrations")}
        with op.batch_alter_table("integrations") as batch_op:
            if "comparison_window_minutes" in cols:
                batch_op.drop_column("comparison_window_minutes")
