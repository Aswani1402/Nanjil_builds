"""Default 30-minute quotation window and per-RFQ comparison override.

Revision ID: 0022_default_comparison_window
Revises: 0021_private_upload_objects
"""

from alembic import op
import sqlalchemy as sa

revision = "0022_default_comparison_window"
down_revision = "0021_private_upload_objects"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "integrations" in tables:
        columns = {column["name"] for column in inspector.get_columns("integrations")}
        if "comparison_window_minutes" in columns:
            op.execute(
                sa.text(
                    "UPDATE integrations SET comparison_window_minutes = 30 "
                    "WHERE comparison_window_minutes IS NULL OR comparison_window_minutes = 0"
                )
            )
            with op.batch_alter_table("integrations") as batch_op:
                batch_op.alter_column(
                    "comparison_window_minutes",
                    existing_type=sa.Integer(),
                    server_default="30",
                    existing_nullable=False,
                )

    if "rfqs" in tables:
        rfq_columns = {column["name"] for column in inspector.get_columns("rfqs")}
        if "comparison_window_minutes" not in rfq_columns:
            op.add_column("rfqs", sa.Column("comparison_window_minutes", sa.Integer(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "rfqs" in tables:
        rfq_columns = {column["name"] for column in inspector.get_columns("rfqs")}
        if "comparison_window_minutes" in rfq_columns:
            with op.batch_alter_table("rfqs") as batch_op:
                batch_op.drop_column("comparison_window_minutes")

    if "integrations" in tables:
        columns = {column["name"] for column in inspector.get_columns("integrations")}
        if "comparison_window_minutes" in columns:
            with op.batch_alter_table("integrations") as batch_op:
                batch_op.alter_column(
                    "comparison_window_minutes",
                    existing_type=sa.Integer(),
                    server_default="0",
                    existing_nullable=False,
                )
