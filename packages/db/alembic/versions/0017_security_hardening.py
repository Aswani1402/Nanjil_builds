"""Security hardening: token revocation version, password reset, admin 2FA, vendor enquiries

Revision ID: 0017_security_hardening
Revises: 0016_whatsapp_foundation
Create Date: 2026-12-04 06:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0017_security_hardening"
down_revision: Union[str, None] = "0016_whatsapp_foundation"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "users" in tables:
        user_cols = {c["name"] for c in inspector.get_columns("users")}
        if "token_version" not in user_cols:
            with op.batch_alter_table("users") as batch_op:
                batch_op.add_column(sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"))

    if "password_reset_tokens" not in tables:
        op.create_table(
            "password_reset_tokens",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("user_id", sa.String(length=32), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("token_hash", sa.String(length=128), nullable=False, unique=True),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("used_at", sa.DateTime(), nullable=True),
            sa.Column("requested_ip", sa.String(length=64), nullable=True),
            sa.Column("delivery_status", sa.String(length=32), nullable=False, server_default="mock_sent"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_password_reset_tokens_user_id", "password_reset_tokens", ["user_id"])
        op.create_index("ix_password_reset_tokens_token_hash", "password_reset_tokens", ["token_hash"], unique=True)
        op.create_index("ix_password_reset_tokens_expires_at", "password_reset_tokens", ["expires_at"])

    if "admin_2fa_challenges" not in tables:
        op.create_table(
            "admin_2fa_challenges",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("user_id", sa.String(length=32), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("code_hash", sa.String(length=128), nullable=False),
            sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="5"),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("consumed_at", sa.DateTime(), nullable=True),
            sa.Column("delivery_status", sa.String(length=32), nullable=False, server_default="mock_sent"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_admin_2fa_challenges_user_id", "admin_2fa_challenges", ["user_id"])
        op.create_index("ix_admin_2fa_challenges_expires_at", "admin_2fa_challenges", ["expires_at"])

    if "vendor_contact_enquiries" not in tables:
        op.create_table(
            "vendor_contact_enquiries",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("vendor_id", sa.String(length=32), sa.ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False),
            sa.Column("org_id", sa.String(length=32), nullable=True),
            sa.Column("user_id", sa.String(length=32), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("source", sa.String(length=50), nullable=False, server_default="builder_enquiry"),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_vendor_contact_enquiries_vendor_id", "vendor_contact_enquiries", ["vendor_id"])
        op.create_index("ix_vendor_contact_enquiries_org_id", "vendor_contact_enquiries", ["org_id"])
        op.create_index("ix_vendor_contact_enquiries_user_id", "vendor_contact_enquiries", ["user_id"])
        op.create_index("ix_vendor_enquiry_vendor_org", "vendor_contact_enquiries", ["vendor_id", "org_id"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "vendor_contact_enquiries" in tables:
        op.drop_table("vendor_contact_enquiries")
    if "admin_2fa_challenges" in tables:
        op.drop_table("admin_2fa_challenges")
    if "password_reset_tokens" in tables:
        op.drop_table("password_reset_tokens")

    if "users" in tables:
        user_cols = {c["name"] for c in inspector.get_columns("users")}
        if "token_version" in user_cols:
            with op.batch_alter_table("users") as batch_op:
                batch_op.drop_column("token_version")
