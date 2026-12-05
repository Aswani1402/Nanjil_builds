"""Connected catalogue: material codes/aliases, service taxonomy, vendor mappings, and vendor flags

Revision ID: 0008_connected_catalogue
Revises: 0007_procurement_concurrency
Create Date: 2026-12-03 12:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '0008_connected_catalogue'
down_revision: Union[str, None] = '0007_procurement_concurrency'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    # 1. Extend materials table
    mat_cols = {c['name'] for c in inspector.get_columns('materials')} if 'materials' in tables else set()
    mat_indexes = {i['name'] for i in inspector.get_indexes('materials')} if 'materials' in tables else set()
    if 'materials' in tables:
        with op.batch_alter_table('materials') as batch_op:
            if 'material_code' not in mat_cols:
                batch_op.add_column(sa.Column('material_code', sa.String(length=64), nullable=True))
            if 'grade_variant' not in mat_cols:
                batch_op.add_column(sa.Column('grade_variant', sa.String(length=255), nullable=True))
            if 'is_active' not in mat_cols:
                batch_op.add_column(sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()))
        if 'ix_materials_material_code' not in mat_indexes:
            op.create_index('ix_materials_material_code', 'materials', ['material_code'], unique=True)

        # Deterministically backfill canonical material_code for existing records lacking one
        bind.execute(
            sa.text(
                "UPDATE materials SET material_code = UPPER(REPLACE(id, 'mat_', 'MAT-')) "
                "WHERE material_code IS NULL"
            )
        )

    # 2. material_aliases
    if 'material_aliases' not in tables:
        op.create_table(
            'material_aliases',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('material_id', sa.String(length=32), sa.ForeignKey('materials.id', ondelete='CASCADE'), nullable=False),
            sa.Column('alias_name', sa.String(length=255), nullable=False),
            sa.Column('locale', sa.String(length=16), nullable=False, server_default='en'),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index('ix_material_aliases_material_id', 'material_aliases', ['material_id'])
        op.create_index('ix_material_aliases_alias_name', 'material_aliases', ['alias_name'])
        op.create_index('ix_material_aliases_mat_alias', 'material_aliases', ['material_id', 'alias_name'], unique=True)

    # 3. service_categories & services
    if 'service_categories' not in tables:
        op.create_table(
            'service_categories',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('name', sa.String(length=255), nullable=False, unique=True),
            sa.Column('slug', sa.String(length=255), nullable=False, unique=True),
            sa.Column('description', sa.Text(), nullable=True),
            sa.Column('sort_order', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index('ix_service_categories_slug', 'service_categories', ['slug'], unique=True)

    if 'services' not in tables:
        op.create_table(
            'services',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('service_category_id', sa.String(length=32), sa.ForeignKey('service_categories.id'), nullable=False),
            sa.Column('service_code', sa.String(length=64), nullable=True),
            sa.Column('name', sa.String(length=255), nullable=False),
            sa.Column('slug', sa.String(length=255), nullable=False),
            sa.Column('provider_type', sa.String(length=50), nullable=False, server_default='service_provider'),
            sa.Column('description', sa.Text(), nullable=True),
            sa.Column('pricing_unit', sa.String(length=50), nullable=False, server_default='Job'),
            sa.Column('rfq_details_prompt', sa.Text(), nullable=True),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index('ix_services_service_category_id', 'services', ['service_category_id'])
        op.create_index('ix_services_service_code', 'services', ['service_code'], unique=True)
        op.create_index('ix_services_name', 'services', ['name'])
        op.create_index('ix_services_slug', 'services', ['slug'])
        op.create_index('ix_svc_cat_name', 'services', ['service_category_id', 'name'], unique=True)

    # 4. Extend vendors table
    if 'vendors' in tables:
        vnd_cols = {c['name'] for c in inspector.get_columns('vendors')}
        with op.batch_alter_table('vendors') as batch_op:
            if 'is_active' not in vnd_cols:
                batch_op.add_column(sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()))
            if 'is_public_directory' not in vnd_cols:
                batch_op.add_column(sa.Column('is_public_directory', sa.Boolean(), nullable=False, server_default=sa.true()))
            if 'lead_origin' not in vnd_cols:
                batch_op.add_column(sa.Column('lead_origin', sa.String(length=100), nullable=True))
            if 'duplicate_review_status' not in vnd_cols:
                batch_op.add_column(sa.Column('duplicate_review_status', sa.String(length=50), nullable=True))

    # 5. vendor_materials & vendor_services
    if 'vendor_materials' not in tables:
        op.create_table(
            'vendor_materials',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('vendor_id', sa.String(length=32), sa.ForeignKey('vendors.id', ondelete='CASCADE'), nullable=False),
            sa.Column('material_id', sa.String(length=32), sa.ForeignKey('materials.id', ondelete='CASCADE'), nullable=False),
            sa.Column('mapping_status', sa.String(length=50), nullable=False, server_default='candidate'),
            sa.Column('mapping_source', sa.String(length=100), nullable=True),
            sa.Column('vendor_unit', sa.String(length=50), nullable=True),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index('ix_vendor_materials_vendor_id', 'vendor_materials', ['vendor_id'])
        op.create_index('ix_vendor_materials_material_id', 'vendor_materials', ['material_id'])
        op.create_index('ix_vmm_vendor_material', 'vendor_materials', ['vendor_id', 'material_id'], unique=True)

    if 'vendor_services' not in tables:
        op.create_table(
            'vendor_services',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('vendor_id', sa.String(length=32), sa.ForeignKey('vendors.id', ondelete='CASCADE'), nullable=False),
            sa.Column('service_id', sa.String(length=32), sa.ForeignKey('services.id', ondelete='CASCADE'), nullable=False),
            sa.Column('mapping_status', sa.String(length=50), nullable=False, server_default='candidate'),
            sa.Column('mapping_source', sa.String(length=100), nullable=True),
            sa.Column('service_unit', sa.String(length=50), nullable=True),
            sa.Column('service_area', sa.String(length=255), nullable=True),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index('ix_vendor_services_vendor_id', 'vendor_services', ['vendor_id'])
        op.create_index('ix_vendor_services_service_id', 'vendor_services', ['service_id'])
        op.create_index('ix_vsm_vendor_service', 'vendor_services', ['vendor_id', 'service_id'], unique=True)

    # 6. Extend requirement_line_items with service_id
    if 'requirement_line_items' in tables:
        rli_cols = {c['name'] for c in inspector.get_columns('requirement_line_items')}
        if 'service_id' not in rli_cols:
            with op.batch_alter_table('requirement_line_items') as batch_op:
                batch_op.add_column(sa.Column('service_id', sa.String(length=32), nullable=True))
                batch_op.create_foreign_key('fk_rli_service_id', 'services', ['service_id'], ['id'])
            op.create_index('ix_requirement_line_items_service_id', 'requirement_line_items', ['service_id'])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if 'requirement_line_items' in tables:
        rli_cols = {c['name'] for c in inspector.get_columns('requirement_line_items')}
        if 'service_id' in rli_cols:
            rli_indexes = {i['name'] for i in inspector.get_indexes('requirement_line_items')}
            if 'ix_requirement_line_items_service_id' in rli_indexes:
                op.drop_index('ix_requirement_line_items_service_id', table_name='requirement_line_items')
            rli_fks = {fk['name'] for fk in inspector.get_foreign_keys('requirement_line_items') if fk.get('name')}
            with op.batch_alter_table('requirement_line_items') as batch_op:
                if 'fk_rli_service_id' in rli_fks:
                    batch_op.drop_constraint('fk_rli_service_id', type_='foreignkey')
                batch_op.drop_column('service_id')

    for tbl in ('vendor_services', 'vendor_materials'):
        if tbl in tables:
            op.drop_table(tbl)

    if 'vendors' in tables:
        vnd_cols = {c['name'] for c in inspector.get_columns('vendors')}
        with op.batch_alter_table('vendors') as batch_op:
            for col in ('duplicate_review_status', 'lead_origin', 'is_public_directory', 'is_active'):
                if col in vnd_cols:
                    batch_op.drop_column(col)

    for tbl in ('services', 'service_categories', 'material_aliases'):
        if tbl in tables:
            op.drop_table(tbl)

    if 'materials' in tables:
        mat_cols = {c['name'] for c in inspector.get_columns('materials')}
        mat_indexes = {i['name'] for i in inspector.get_indexes('materials')}
        if 'ix_materials_material_code' in mat_indexes:
            op.drop_index('ix_materials_material_code', table_name='materials')
        with op.batch_alter_table('materials') as batch_op:
            for col in ('is_active', 'grade_variant', 'material_code'):
                if col in mat_cols:
                    batch_op.drop_column(col)
