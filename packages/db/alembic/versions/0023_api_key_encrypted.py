"""Store an encrypted copy of active API keys and a key label

Revision ID: 0023_api_key_encrypted
Revises: 0022_default_comparison_window
Create Date: 2026-12-12 11:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '0023_api_key_encrypted'
down_revision: Union[str, None] = '0022_default_comparison_window'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if 'integration_credentials' not in set(inspector.get_table_names()):
        return
    columns = {c['name'] for c in inspector.get_columns('integration_credentials')}
    if 'api_key_encrypted' not in columns:
        op.add_column('integration_credentials', sa.Column('api_key_encrypted', sa.Text(), nullable=True))
    if 'key_label' not in columns:
        op.add_column('integration_credentials', sa.Column('key_label', sa.String(length=100), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if 'integration_credentials' not in set(inspector.get_table_names()):
        return
    columns = {c['name'] for c in inspector.get_columns('integration_credentials')}
    if 'key_label' in columns:
        op.drop_column('integration_credentials', 'key_label')
    if 'api_key_encrypted' in columns:
        op.drop_column('integration_credentials', 'api_key_encrypted')
