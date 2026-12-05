"""Vendor trust levels

Adds a graded trust level to vendors, replacing the implicit binary verified flag
for trust-sensitive matching while keeping ``is_verified`` for backwards
compatibility. Existing rows default to ``unverified``; the seeder/admin flows
can promote them to ``basic``, ``trusted`` or ``preferred``.

The baseline migration (0001) materialises ``Base.metadata``, so a brand-new
database already has ``trust_level``. This revision therefore inspects the live
schema first and only adds what is missing, which keeps ``upgrade head`` safe on
both fresh and previously-migrated databases.

Revision ID: 0019_trust_levels
Revises: 0018_approval_tiers_po_revisions
"""

from alembic import op
import sqlalchemy as sa

revision = "0019_trust_levels"
down_revision = "0018_approval_tiers_po_revisions"
branch_labels = None
depends_on = None

INDEX_NAME = "ix_vendors_trust_level"


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if "vendors" not in tables:
        return

    cols = {c["name"] for c in inspector.get_columns("vendors")}
    if "trust_level" not in cols:
        op.add_column(
            "vendors",
            sa.Column(
                "trust_level",
                sa.String(length=50),
                nullable=False,
                server_default="unverified",
            ),
        )

    op.execute(
        "UPDATE vendors SET trust_level = 'trusted' "
        "WHERE is_verified = true AND trust_level = 'unverified'"
    )

    indexes = {i["name"] for i in inspector.get_indexes("vendors")}
    if INDEX_NAME not in indexes:
        op.create_index(INDEX_NAME, "vendors", ["trust_level"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if "vendors" not in tables:
        return

    indexes = {i["name"] for i in inspector.get_indexes("vendors")}
    if INDEX_NAME in indexes:
        op.drop_index(INDEX_NAME, table_name="vendors")

    cols = {c["name"] for c in inspector.get_columns("vendors")}
    if "trust_level" in cols:
        with op.batch_alter_table("vendors") as batch_op:
            batch_op.drop_column("trust_level")
