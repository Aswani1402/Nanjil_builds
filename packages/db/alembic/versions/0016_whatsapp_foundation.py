"""Official WhatsApp Cloud API foundation: consent, OTP, templates and delivery logs

Revision ID: 0016_whatsapp_foundation
Revises: 0015_webhooks_po_cmp_window
Create Date: 2026-12-03 20:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0016_whatsapp_foundation"
down_revision: Union[str, None] = "0015_webhooks_po_cmp_window"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "whatsapp_consents" not in tables:
        op.create_table(
            "whatsapp_consents",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("vendor_id", sa.String(length=32), sa.ForeignKey("vendors.id", ondelete="SET NULL"), nullable=True),
            sa.Column("user_id", sa.String(length=32), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("phone", sa.String(length=20), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="granted"),
            sa.Column("source", sa.String(length=50), nullable=False, server_default="vendor_portal"),
            sa.Column("consent_text_version", sa.String(length=50), nullable=False, server_default="2026-12"),
            sa.Column("ip_address", sa.String(length=64), nullable=True),
            sa.Column("user_agent", sa.String(length=255), nullable=True),
            sa.Column("granted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_wa_consent_phone", "whatsapp_consents", ["phone"])
        op.create_index("ix_wa_consent_vendor", "whatsapp_consents", ["vendor_id"])
        op.create_index("ix_wa_consent_status", "whatsapp_consents", ["status"])
        op.create_index("ix_wa_consent_phone_status", "whatsapp_consents", ["phone", "status"])
        op.create_index("ix_wa_consent_vendor_status", "whatsapp_consents", ["vendor_id", "status"])

    if "whatsapp_otps" not in tables:
        op.create_table(
            "whatsapp_otps",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("phone", sa.String(length=20), nullable=False),
            sa.Column("purpose", sa.String(length=50), nullable=False, server_default="phone_verification"),
            sa.Column("code_hash", sa.String(length=128), nullable=False),
            sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="5"),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("provider_message_id", sa.String(length=128), nullable=True),
            sa.Column("delivery_status", sa.String(length=32), nullable=False, server_default="mock_sent"),
            sa.Column("requested_ip", sa.String(length=64), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_whatsapp_otps_phone", "whatsapp_otps", ["phone"])
        op.create_index("ix_whatsapp_otps_purpose", "whatsapp_otps", ["purpose"])
        op.create_index("ix_whatsapp_otps_phone_purpose", "whatsapp_otps", ["phone", "purpose"])

    if "whatsapp_templates" not in tables:
        op.create_table(
            "whatsapp_templates",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("name", sa.String(length=100), nullable=False),
            sa.Column("display_name", sa.String(length=255), nullable=False),
            sa.Column("language", sa.String(length=20), nullable=False, server_default="en"),
            sa.Column("category", sa.String(length=32), nullable=False, server_default="utility"),
            sa.Column("body_template", sa.Text(), nullable=False),
            sa.Column("variables_json", sa.Text(), nullable=False, server_default="[]"),
            sa.Column("meta_template_name", sa.String(length=100), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="approved"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_whatsapp_templates_name", "whatsapp_templates", ["name"], unique=True)

    if "whatsapp_messages" not in tables:
        op.create_table(
            "whatsapp_messages",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("vendor_id", sa.String(length=32), sa.ForeignKey("vendors.id", ondelete="SET NULL"), nullable=True),
            sa.Column("consent_id", sa.String(length=32), sa.ForeignKey("whatsapp_consents.id", ondelete="SET NULL"), nullable=True),
            sa.Column("template_name", sa.String(length=100), nullable=False),
            sa.Column("recipient", sa.String(length=20), nullable=False),
            sa.Column("parameters_json", sa.Text(), nullable=False),
            sa.Column("rendered_body", sa.Text(), nullable=False),
            sa.Column("provider", sa.String(length=32), nullable=False),
            sa.Column("provider_message_id", sa.String(length=128), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="queued"),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_whatsapp_messages_vendor", "whatsapp_messages", ["vendor_id"])
        op.create_index("ix_whatsapp_messages_template", "whatsapp_messages", ["template_name"])
        op.create_index("ix_whatsapp_messages_recipient", "whatsapp_messages", ["recipient"])
        op.create_index("ix_whatsapp_messages_status", "whatsapp_messages", ["status"])
        op.create_index("ix_whatsapp_messages_provider_message_id", "whatsapp_messages", ["provider_message_id"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    for table in ("whatsapp_messages", "whatsapp_templates", "whatsapp_otps", "whatsapp_consents"):
        if table in tables:
            op.drop_table(table)
