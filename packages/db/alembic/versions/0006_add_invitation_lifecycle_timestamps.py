"""Add first_opened_at and first_responded_at lifecycle timestamps to rfq_vendor_invitations

Revision ID: 0006_add_invite_timestamps
Revises: 0005_add_active_rfq_claims
Create Date: 2026-12-02 17:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '0006_add_invite_timestamps'
down_revision: Union[str, None] = '0005_add_active_rfq_claims'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c['name'] for c in inspector.get_columns('rfq_vendor_invitations')}

    with op.batch_alter_table('rfq_vendor_invitations') as batch_op:
        if 'first_opened_at' not in cols:
            batch_op.add_column(sa.Column('first_opened_at', sa.DateTime(), nullable=True))
        if 'first_responded_at' not in cols:
            batch_op.add_column(sa.Column('first_responded_at', sa.DateTime(), nullable=True))

    # Preserve existing invitations and backfill initial lifecycle timestamps non-destructively
    inv_table = sa.table(
        'rfq_vendor_invitations',
        sa.column('status', sa.String),
        sa.column('created_at', sa.DateTime),
        sa.column('updated_at', sa.DateTime),
        sa.column('first_opened_at', sa.DateTime),
        sa.column('first_responded_at', sa.DateTime),
    )
    bind.execute(
        inv_table.update()
        .where(sa.and_(inv_table.c.status.in_(['viewed', 'quoted']), inv_table.c.first_opened_at.is_(None)))
        .values(first_opened_at=sa.func.coalesce(inv_table.c.updated_at, inv_table.c.created_at))
    )
    bind.execute(
        inv_table.update()
        .where(sa.and_(inv_table.c.status == 'quoted', inv_table.c.first_responded_at.is_(None)))
        .values(first_responded_at=sa.func.coalesce(inv_table.c.updated_at, inv_table.c.created_at))
    )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c['name'] for c in inspector.get_columns('rfq_vendor_invitations')}

    with op.batch_alter_table('rfq_vendor_invitations') as batch_op:
        if 'first_responded_at' in cols:
            batch_op.drop_column('first_responded_at')
        if 'first_opened_at' in cols:
            batch_op.drop_column('first_opened_at')
