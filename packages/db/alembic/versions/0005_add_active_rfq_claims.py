"""Add active_rfq_line_item_claims table for durable atomic line-item claiming

Revision ID: 0005_add_active_rfq_claims
Revises: 0004_add_rfq_line_items
Create Date: 2026-11-28 15:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '0005_add_active_rfq_claims'
down_revision: Union[str, None] = '0004_add_rfq_line_items'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    # 1. Create active_rfq_line_item_claims table if not exists
    if 'active_rfq_line_item_claims' not in tables:
        op.create_table(
            'active_rfq_line_item_claims',
            sa.Column('requirement_line_item_id', sa.String(length=32), sa.ForeignKey('requirement_line_items.id', name='fk_claim_rli_id', ondelete='CASCADE'), primary_key=True),
            sa.Column('rfq_id', sa.String(length=32), sa.ForeignKey('rfqs.id', name='fk_claim_rfq_id', ondelete='CASCADE'), nullable=False),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now())
        )
        op.create_index('ix_active_claim_rfq_id', 'active_rfq_line_item_claims', ['rfq_id'])

    # 2. Backfill active claims for all currently open RFQs
    rfq_table = sa.table('rfqs', sa.column('id', sa.String), sa.column('status', sa.String))
    rfq_li_table = sa.table('rfq_line_items', sa.column('rfq_id', sa.String), sa.column('requirement_line_item_id', sa.String))
    claims_table = sa.table('active_rfq_line_item_claims', sa.column('requirement_line_item_id', sa.String), sa.column('rfq_id', sa.String))

    try:
        open_items = bind.execute(
            sa.select(rfq_li_table.c.requirement_line_item_id, rfq_li_table.c.rfq_id)
            .select_from(rfq_li_table.join(rfq_table, rfq_li_table.c.rfq_id == rfq_table.c.id))
            .where(rfq_table.c.status == 'open')
        ).fetchall()

        for rli_id, rfq_id in open_items:
            exists = bind.execute(
                sa.select(sa.func.count()).select_from(claims_table).where(claims_table.c.requirement_line_item_id == rli_id)
            ).scalar()
            if not exists:
                bind.execute(claims_table.insert().values(requirement_line_item_id=rli_id, rfq_id=rfq_id))
    except Exception:
        pass

def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'active_rfq_line_item_claims' in tables:
        op.drop_table('active_rfq_line_item_claims')
