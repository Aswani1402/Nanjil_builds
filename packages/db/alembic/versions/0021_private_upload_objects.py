"""Track private object-storage metadata for vendor catalogue uploads.

Revision ID: 0021_private_upload_objects
Revises: 0020_mapping_review_fields
"""

from alembic import op
import sqlalchemy as sa

revision = "0021_private_upload_objects"
down_revision = "0020_mapping_review_fields"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "vendor_import_batches" not in set(inspector.get_table_names()):
        return
    existing = {column["name"] for column in inspector.get_columns("vendor_import_batches")}
    columns = (
        ("storage_key", sa.String(length=512)),
        ("storage_backend", sa.String(length=32)),
        ("storage_content_type", sa.String(length=255)),
        ("storage_size_bytes", sa.Integer()),
    )
    for name, column_type in columns:
        if name not in existing:
            op.add_column("vendor_import_batches", sa.Column(name, column_type, nullable=True))
    inspector = sa.inspect(bind)
    indexes = {index["name"] for index in inspector.get_indexes("vendor_import_batches")}
    if "ix_vendor_import_batches_storage_key" not in indexes:
        op.create_index(
            "ix_vendor_import_batches_storage_key",
            "vendor_import_batches",
            ["storage_key"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "vendor_import_batches" not in set(inspector.get_table_names()):
        return
    indexes = {index["name"] for index in inspector.get_indexes("vendor_import_batches")}
    if "ix_vendor_import_batches_storage_key" in indexes:
        op.drop_index("ix_vendor_import_batches_storage_key", table_name="vendor_import_batches")
    existing = {column["name"] for column in inspector.get_columns("vendor_import_batches")}
    with op.batch_alter_table("vendor_import_batches") as batch_op:
        for name in ("storage_size_bytes", "storage_content_type", "storage_backend", "storage_key"):
            if name in existing:
                batch_op.drop_column(name)
