"""Initial canonical schema migration for NanjilBuilds

Revision ID: 0001_initial_schema
Revises: 
Create Date: 2026-11-25 21:12:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from packages.db.models.base import Base
import packages.db.models # Ensure all models are registered in Base.metadata

# revision identifiers, used by Alembic.
revision: str = '0001_initial_schema'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    bind = op.get_bind()
    # Create all baseline tables if not already present
    Base.metadata.create_all(bind=bind)

def downgrade() -> None:
    pass
