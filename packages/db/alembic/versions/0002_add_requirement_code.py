"""Add requirement_code to requirements table with safe backfill

Revision ID: 0002_add_requirement_code
Revises: 0001_initial_schema
Create Date: 2026-11-27 14:00:00.000000

"""
from typing import Sequence, Union
from datetime import datetime, timezone
from alembic import op
import sqlalchemy as sa

revision: str = '0002_add_requirement_code'
down_revision: Union[str, None] = '0001_initial_schema'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [col['name'] for col in inspector.get_columns('requirements')]

    # 1. Add column if not already present
    if 'requirement_code' not in columns:
        with op.batch_alter_table('requirements') as batch_op:
            batch_op.add_column(sa.Column('requirement_code', sa.String(length=100), nullable=True))

    # 2. Backfill any existing requirements that lack a requirement_code
    req_table = sa.table(
        'requirements',
        sa.column('id', sa.String),
        sa.column('created_at', sa.DateTime),
        sa.column('requirement_code', sa.String)
    )

    connection = bind
    unfilled = connection.execute(
        sa.select(req_table.c.id, req_table.c.created_at).where(
            req_table.c.requirement_code.is_(None)
        ).order_by(req_table.c.created_at.asc(), req_table.c.id.asc())
    ).fetchall()

    if unfilled:
        # Map per date prefix
        date_counters = {}
        for row in unfilled:
            req_id = row[0]
            created_dt = row[1]
            if isinstance(created_dt, str):
                try:
                    d_str = created_dt.split()[0].replace("-", "")
                except Exception:
                    d_str = datetime.now(timezone.utc).strftime("%Y%m%d")
            elif isinstance(created_dt, datetime):
                d_str = created_dt.strftime("%Y%m%d")
            else:
                d_str = datetime.now(timezone.utc).strftime("%Y%m%d")

            date_counters[d_str] = date_counters.get(d_str, 0) + 1
            code = f"REQ-{d_str}-{date_counters[d_str]:03d}"

            connection.execute(
                req_table.update().where(req_table.c.id == req_id).values(requirement_code=code)
            )

    # 3. Create unique index if not exists
    existing_indexes = [idx['name'] for idx in inspector.get_indexes('requirements')]
    if 'ix_requirements_requirement_code' not in existing_indexes:
        with op.batch_alter_table('requirements') as batch_op:
            batch_op.create_index('ix_requirements_requirement_code', ['requirement_code'], unique=True)

def downgrade() -> None:
    with op.batch_alter_table('requirements') as batch_op:
        batch_op.drop_index('ix_requirements_requirement_code')
        batch_op.drop_column('requirement_code')
