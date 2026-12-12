"""Add document_counters table and uq_purchase_orders_quote_id unique index

Revision ID: 0007_procurement_concurrency
Revises: 0006_add_invite_timestamps
Create Date: 2026-12-02 21:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '0007_procurement_concurrency'
down_revision: Union[str, None] = '0006_add_invite_timestamps'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _extract_prefix_maxima(bind, table_name: str, column_name: str, expected_prefix_parts: int) -> dict[str, int]:
    """Compute highest integer suffix per document-number prefix safely across SQLite and PostgreSQL."""
    rows = bind.execute(sa.text(f"SELECT {column_name} FROM {table_name} WHERE {column_name} IS NOT NULL")).fetchall()
    maxima: dict[str, int] = {}
    for (val,) in rows:
        if not val or "-" not in val:
            continue
        parts = str(val).rsplit("-", 1)
        if len(parts) != 2 or not parts[1].isdigit():
            continue
        prefix = f"{parts[0]}-"
        if prefix.count("-") < expected_prefix_parts:
            continue
        seq = int(parts[1])
        if seq > maxima.get(prefix, 0):
            maxima[prefix] = seq
    return maxima


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if 'document_counters' not in tables:
        op.create_table(
            'document_counters',
            sa.Column('counter_key', sa.String(length=100), primary_key=True),
            sa.Column('last_value', sa.BigInteger(), nullable=False, server_default='0'),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )

    counters_table = sa.table(
        'document_counters',
        sa.column('counter_key', sa.String),
        sa.column('last_value', sa.BigInteger),
        sa.column('created_at', sa.DateTime),
        sa.column('updated_at', sa.DateTime),
    )

    seeded_maxima: dict[str, int] = {}
    for tbl, col, min_dashes in (
        ('quotes', 'quote_number', 3),
        ('purchase_orders', 'po_number', 3),
        ('rfqs', 'rfq_number', 3),
        ('requirements', 'requirement_code', 2),
    ):
        if tbl in tables:
            for prefix, max_val in _extract_prefix_maxima(bind, tbl, col, min_dashes).items():
                if max_val > seeded_maxima.get(prefix, 0):
                    seeded_maxima[prefix] = max_val

    for key, val in seeded_maxima.items():
        existing = bind.execute(
            sa.select(counters_table.c.last_value).where(counters_table.c.counter_key == key)
        ).fetchone()
        if existing is None:
            # Older databases created this table without timestamp server
            # defaults, so supply timestamps explicitly.
            bind.execute(
                counters_table.insert().values(
                    counter_key=key,
                    last_value=val,
                    created_at=sa.func.now(),
                    updated_at=sa.func.now(),
                )
            )
        elif existing[0] < val:
            bind.execute(
                counters_table.update()
                .where(counters_table.c.counter_key == key)
                .values(last_value=val, updated_at=sa.func.now())
            )

    if 'purchase_orders' in tables:
        existing_indexes = {idx['name'] for idx in inspector.get_indexes('purchase_orders')}
        if 'uq_purchase_orders_quote_id' not in existing_indexes:
            dup_quotes = bind.execute(
                sa.text(
                    "SELECT quote_id FROM purchase_orders GROUP BY quote_id HAVING COUNT(*) > 1"
                )
            ).fetchall()
            if dup_quotes:
                dup_ids = ", ".join(str(r[0]) for r in dup_quotes[:5])
                raise RuntimeError(
                    f"Cannot create unique index uq_purchase_orders_quote_id: duplicate purchase_orders exist for quote_id(s): {dup_ids}"
                )
            op.create_index('uq_purchase_orders_quote_id', 'purchase_orders', ['quote_id'], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if 'purchase_orders' in tables:
        existing_indexes = {idx['name'] for idx in inspector.get_indexes('purchase_orders')}
        if 'uq_purchase_orders_quote_id' in existing_indexes:
            op.drop_index('uq_purchase_orders_quote_id', table_name='purchase_orders')

    if 'document_counters' in tables:
        op.drop_table('document_counters')
