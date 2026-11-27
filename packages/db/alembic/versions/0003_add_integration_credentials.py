"""Add integration_credentials table and org_id to amal_sync_logs

Revision ID: 0003_add_integration_credentials
Revises: 0002_add_requirement_code
Create Date: 2026-11-27 15:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '0003_add_integration_credentials'
down_revision: Union[str, None] = '0002_add_requirement_code'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    # 1. Create integration_credentials table if not exists
    if 'integration_credentials' not in tables:
        op.create_table(
            'integration_credentials',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('org_id', sa.String(length=32), sa.ForeignKey('organizations.id'), nullable=False),
            sa.Column('integration_name', sa.String(length=50), nullable=False, server_default='amal'),
            sa.Column('client_id', sa.String(length=100), nullable=False),
            sa.Column('secret_key', sa.String(length=255), nullable=False),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.sql.expression.true()),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now())
        )
        op.create_index('ix_integration_credentials_org_id', 'integration_credentials', ['org_id'])
        op.create_index('ix_integration_credentials_client_id', 'integration_credentials', ['client_id'], unique=True)
        op.create_index('ix_inc_org_integration', 'integration_credentials', ['org_id', 'integration_name'])

    # 2. Add org_id to amal_sync_logs if not present
    if 'amal_sync_logs' in tables:
        sync_columns = [col['name'] for col in inspector.get_columns('amal_sync_logs')]
        if 'org_id' not in sync_columns:
            with op.batch_alter_table('amal_sync_logs') as batch_op:
                batch_op.add_column(sa.Column('org_id', sa.String(length=32), sa.ForeignKey('organizations.id', name='fk_amal_sync_logs_org_id'), nullable=True))
                batch_op.create_index('ix_amal_sync_logs_org_id', ['org_id'])
                batch_op.create_index('ix_amal_sync_org_external', ['org_id', 'external_indent_id'])

def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'amal_sync_logs' in tables:
        with op.batch_alter_table('amal_sync_logs') as batch_op:
            batch_op.drop_index('ix_amal_sync_org_external')
            batch_op.drop_index('ix_amal_sync_logs_org_id')
            batch_op.drop_column('org_id')

    if 'integration_credentials' in tables:
        op.drop_table('integration_credentials')
