"""PO acknowledgement, delivery scheduling, GRN partial/full receipts, invoices, and payments

Revision ID: 0014_post_proc_grn_inv
Revises: 0013_service_rfq_eligibility
Create Date: 2026-12-03 18:25:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0014_post_proc_grn_inv"
down_revision: Union[str, None] = "0013_service_rfq_eligibility"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "purchase_orders" in tables:
        cols = {c["name"] for c in inspector.get_columns("purchase_orders")}
        with op.batch_alter_table("purchase_orders") as batch_op:
            if "expected_delivery_date" not in cols:
                batch_op.add_column(sa.Column("expected_delivery_date", sa.Date(), nullable=True))
            if "delivery_schedule_notes" not in cols:
                batch_op.add_column(sa.Column("delivery_schedule_notes", sa.Text(), nullable=True))
            if "acknowledged_at" not in cols:
                batch_op.add_column(sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True))
            if "acknowledged_by" not in cols:
                batch_op.add_column(sa.Column("acknowledged_by", sa.String(length=32), nullable=True))
            if "cancelled_at" not in cols:
                batch_op.add_column(sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True))
            if "cancellation_reason" not in cols:
                batch_op.add_column(sa.Column("cancellation_reason", sa.Text(), nullable=True))

    if "goods_receipt_notes" not in tables:
        op.create_table(
            "goods_receipt_notes",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("purchase_order_id", sa.String(length=32), sa.ForeignKey("purchase_orders.id"), nullable=False),
            sa.Column("org_id", sa.String(length=32), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("grn_number", sa.String(length=100), nullable=False),
            sa.Column("delivery_challan_no", sa.String(length=100), nullable=True),
            sa.Column("received_by", sa.String(length=32), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_goods_receipt_notes_purchase_order_id", "goods_receipt_notes", ["purchase_order_id"])
        op.create_index("ix_goods_receipt_notes_org_id", "goods_receipt_notes", ["org_id"])
        op.create_index("uq_grn_po_number", "goods_receipt_notes", ["purchase_order_id", "grn_number"], unique=True)

    if "goods_receipt_items" not in tables:
        op.create_table(
            "goods_receipt_items",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("grn_id", sa.String(length=32), sa.ForeignKey("goods_receipt_notes.id"), nullable=False),
            sa.Column("purchase_order_item_id", sa.String(length=32), sa.ForeignKey("purchase_order_items.id"), nullable=False),
            sa.Column("received_qty", sa.BigInteger(), nullable=False),
            sa.Column("accepted_qty", sa.BigInteger(), nullable=False),
            sa.Column("rejected_qty", sa.BigInteger(), nullable=False, server_default="0"),
            sa.Column("damaged_qty", sa.BigInteger(), nullable=False, server_default="0"),
            sa.Column("remarks", sa.Text(), nullable=True),
        )
        op.create_index("ix_goods_receipt_items_grn_id", "goods_receipt_items", ["grn_id"])
        op.create_index("ix_goods_receipt_items_purchase_order_item_id", "goods_receipt_items", ["purchase_order_item_id"])

    if "po_invoices" not in tables:
        op.create_table(
            "po_invoices",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("purchase_order_id", sa.String(length=32), sa.ForeignKey("purchase_orders.id"), nullable=False),
            sa.Column("vendor_id", sa.String(length=32), sa.ForeignKey("vendors.id"), nullable=False),
            sa.Column("invoice_number", sa.String(length=100), nullable=False),
            sa.Column("invoice_date", sa.Date(), nullable=True),
            sa.Column("amount_paise", sa.BigInteger(), nullable=False),
            sa.Column("status", sa.String(length=50), nullable=False, server_default="submitted"),
            sa.Column("submitted_by", sa.String(length=32), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("reviewed_by", sa.String(length=32), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_po_invoices_purchase_order_id", "po_invoices", ["purchase_order_id"])
        op.create_index("ix_po_invoices_vendor_id", "po_invoices", ["vendor_id"])
        op.create_index("uq_po_invoice_number", "po_invoices", ["purchase_order_id", "invoice_number"], unique=True)

    if "po_payments" not in tables:
        op.create_table(
            "po_payments",
            sa.Column("id", sa.String(length=32), primary_key=True),
            sa.Column("purchase_order_id", sa.String(length=32), sa.ForeignKey("purchase_orders.id"), nullable=False),
            sa.Column("invoice_id", sa.String(length=32), sa.ForeignKey("po_invoices.id"), nullable=True),
            sa.Column("payment_reference", sa.String(length=150), nullable=False),
            sa.Column("payment_mode", sa.String(length=50), nullable=False, server_default="bank_transfer"),
            sa.Column("amount_paise", sa.BigInteger(), nullable=False),
            sa.Column("paid_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("recorded_by", sa.String(length=32), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_po_payments_purchase_order_id", "po_payments", ["purchase_order_id"])
        op.create_index("ix_po_payments_invoice_id", "po_payments", ["invoice_id"])
        op.create_index("uq_po_payment_ref", "po_payments", ["purchase_order_id", "payment_reference"], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    for tbl in ("po_payments", "po_invoices", "goods_receipt_items", "goods_receipt_notes"):
        if tbl in tables:
            op.drop_table(tbl)

    if "purchase_orders" in tables:
        cols = {c["name"] for c in inspector.get_columns("purchase_orders")}
        with op.batch_alter_table("purchase_orders") as batch_op:
            for col in (
                "cancellation_reason",
                "cancelled_at",
                "acknowledged_by",
                "acknowledged_at",
                "delivery_schedule_notes",
                "expected_delivery_date",
            ):
                if col in cols:
                    batch_op.drop_column(col)
