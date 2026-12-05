"""Mapping review audit trail

Adds reviewed_by, reviewed_at, reviewer_notes, and rejection_reason to
vendor_materials and vendor_services so that every mapping state transition is
recorded with reviewer identity, timestamp, optional notes, and a mandatory
rejection reason.

Revision ID: 0020_mapping_review_fields
Revises: 0019_trust_levels
"""

from alembic import op
import sqlalchemy as sa

revision = "0020_mapping_review_fields"
down_revision = "0019_trust_levels"
branch_labels = None
depends_on = None

MAPPING_TABLES = ("vendor_materials", "vendor_services")
NEW_COLUMNS = (
    # Candidate mappings have not been reviewed yet, so audit fields must stay
    # nullable when this revision is applied to an existing populated database.
    ("reviewed_by", sa.String(length=32), True),
    ("reviewed_at", sa.DateTime(), True),
    ("reviewer_notes", sa.Text(), True),
    ("rejection_reason", sa.Text(), True),
)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    for table_name in MAPPING_TABLES:
        if table_name not in tables:
            continue
        existing = {c["name"] for c in inspector.get_columns(table_name)}
        for col_name, col_type, nullable in NEW_COLUMNS:
            if col_name not in existing:
                op.add_column(table_name, sa.Column(col_name, col_type, nullable=nullable))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    for table_name in MAPPING_TABLES:
        if table_name not in tables:
            continue
        existing = {c["name"] for c in inspector.get_columns(table_name)}
        with op.batch_alter_table(table_name) as batch_op:
            for col_name, _, _ in reversed(NEW_COLUMNS):
                if col_name in existing:
                    batch_op.drop_column(col_name)
