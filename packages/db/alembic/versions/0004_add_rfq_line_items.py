"""Add rfq_line_items table and title, delivery_address, instructions to rfqs

Revision ID: 0004_add_rfq_line_items
Revises: 0003_add_integration_credentials
Create Date: 2026-11-27 16:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from packages.db.models.base import generate_ulid

revision: str = '0004_add_rfq_line_items'
down_revision: Union[str, None] = '0003_add_integration_credentials'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    # 1. Add optional columns to rfqs table if not present
    if 'rfqs' in tables:
        rfq_cols = [c['name'] for c in inspector.get_columns('rfqs')]
        with op.batch_alter_table('rfqs') as batch_op:
            if 'title' not in rfq_cols:
                batch_op.add_column(sa.Column('title', sa.String(length=255), nullable=True))
            if 'delivery_address' not in rfq_cols:
                batch_op.add_column(sa.Column('delivery_address', sa.Text(), nullable=True))
            if 'instructions' not in rfq_cols:
                batch_op.add_column(sa.Column('instructions', sa.Text(), nullable=True))

    # 2. Create rfq_line_items table if not exists
    if 'rfq_line_items' not in tables:
        op.create_table(
            'rfq_line_items',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('rfq_id', sa.String(length=32), sa.ForeignKey('rfqs.id', name='fk_rfq_line_items_rfq_id'), nullable=False),
            sa.Column('requirement_line_item_id', sa.String(length=32), sa.ForeignKey('requirement_line_items.id', name='fk_rfq_line_items_rli_id'), nullable=False),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now())
        )
        op.create_index('ix_rfq_line_items_rfq_id', 'rfq_line_items', ['rfq_id'])
        op.create_index('ix_rfqi_line_item', 'rfq_line_items', ['requirement_line_item_id'])
        op.create_index('ix_rfqi_rfq_line_item', 'rfq_line_items', ['rfq_id', 'requirement_line_item_id'], unique=True)

    # 3. Backfill existing historical RFQs with their requirement line items
    # For every existing RFQ, link all line items of its parent requirement
    rfqs_table = sa.table('rfqs', sa.column('id', sa.String), sa.column('requirement_id', sa.String))
    rlis_table = sa.table('requirement_line_items', sa.column('id', sa.String), sa.column('requirement_id', sa.String))
    rfq_li_table = sa.table('rfq_line_items', sa.column('id', sa.String), sa.column('rfq_id', sa.String), sa.column('requirement_line_item_id', sa.String))

    existing_rfqs = bind.execute(sa.select(rfqs_table.c.id, rfqs_table.c.requirement_id)).fetchall()
    for rfq_id, req_id in existing_rfqs:
        # Check if already has line items
        count = bind.execute(sa.select(sa.func.count()).select_from(rfq_li_table).where(rfq_li_table.c.rfq_id == rfq_id)).scalar()
        if count == 0:
            req_items = bind.execute(sa.select(rlis_table.c.id).where(rlis_table.c.requirement_id == req_id)).fetchall()
            for (rli_id,) in req_items:
                bind.execute(
                    rfq_li_table.insert().values(
                        id=generate_ulid("rfqi"),
                        rfq_id=rfq_id,
                        requirement_line_item_id=rli_id
                    )
                )

def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'rfq_line_items' in tables:
        op.drop_table('rfq_line_items')

    if 'rfqs' in tables:
        rfq_cols = [c['name'] for c in inspector.get_columns('rfqs')]
        with op.batch_alter_table('rfqs') as batch_op:
            if 'instructions' in rfq_cols:
                batch_op.drop_column('instructions')
            if 'delivery_address' in rfq_cols:
                batch_op.drop_column('delivery_address')
            if 'title' in rfq_cols:
                batch_op.drop_column('title')
