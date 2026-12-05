"""Builder Integration Framework: integrations, hashed API keys, webhooks, idempotency, revisions, external vendors

Revision ID: 0009_builder_integrations
Revises: 0008_connected_catalogue
Create Date: 2026-12-03 12:10:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '0009_builder_integrations'
down_revision: Union[str, None] = '0008_connected_catalogue'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    # 1. integrations table
    if 'integrations' not in tables:
        op.create_table(
            'integrations',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('org_id', sa.String(length=32), sa.ForeignKey('organizations.id'), nullable=False),
            sa.Column('provider', sa.String(length=50), nullable=False, server_default='generic'),
            sa.Column('display_name', sa.String(length=255), nullable=False),
            sa.Column('is_enabled', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index('ix_integrations_org_id', 'integrations', ['org_id'])
        op.create_index('ix_integrations_org_provider', 'integrations', ['org_id', 'provider'])

    # 2. Extend integration_credentials
    if 'integration_credentials' in tables:
        inc_cols = {c['name'] for c in inspector.get_columns('integration_credentials')}
        inc_indexes = {i['name'] for i in inspector.get_indexes('integration_credentials')}
        with op.batch_alter_table('integration_credentials') as batch_op:
            if 'integration_id' not in inc_cols:
                batch_op.add_column(sa.Column('integration_id', sa.String(length=32), nullable=True))
                batch_op.create_foreign_key('fk_inc_integration_id', 'integrations', ['integration_id'], ['id'], ondelete='CASCADE')
            if 'key_prefix' not in inc_cols:
                batch_op.add_column(sa.Column('key_prefix', sa.String(length=32), nullable=True))
            if 'api_key_hash' not in inc_cols:
                batch_op.add_column(sa.Column('api_key_hash', sa.String(length=128), nullable=True))
            if 'created_by' not in inc_cols:
                batch_op.add_column(sa.Column('created_by', sa.String(length=32), nullable=True))
            if 'last_used_at' not in inc_cols:
                batch_op.add_column(sa.Column('last_used_at', sa.DateTime(), nullable=True))
            if 'revoked_at' not in inc_cols:
                batch_op.add_column(sa.Column('revoked_at', sa.DateTime(), nullable=True))
        if 'ix_integration_credentials_integration_id' not in inc_indexes:
            op.create_index('ix_integration_credentials_integration_id', 'integration_credentials', ['integration_id'])
        if 'ix_integration_credentials_key_prefix' not in inc_indexes:
            op.create_index('ix_integration_credentials_key_prefix', 'integration_credentials', ['key_prefix'])
        if 'ix_integration_credentials_api_key_hash' not in inc_indexes:
            op.create_index('ix_integration_credentials_api_key_hash', 'integration_credentials', ['api_key_hash'], unique=True)

    # 3. webhook_endpoints & webhook_deliveries
    if 'webhook_endpoints' not in tables:
        op.create_table(
            'webhook_endpoints',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('integration_id', sa.String(length=32), sa.ForeignKey('integrations.id', ondelete='CASCADE'), nullable=False),
            sa.Column('org_id', sa.String(length=32), sa.ForeignKey('organizations.id'), nullable=False),
            sa.Column('url', sa.String(length=500), nullable=False),
            sa.Column('signing_secret_encrypted', sa.Text(), nullable=False),
            sa.Column('secret_prefix', sa.String(length=24), nullable=False),
            sa.Column('subscribed_events', sa.Text(), nullable=False),
            sa.Column('is_enabled', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('last_verified_at', sa.DateTime(), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index('ix_webhook_endpoints_integration_id', 'webhook_endpoints', ['integration_id'])
        op.create_index('ix_webhook_endpoints_org_id', 'webhook_endpoints', ['org_id'])

    if 'webhook_deliveries' not in tables:
        op.create_table(
            'webhook_deliveries',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('webhook_endpoint_id', sa.String(length=32), sa.ForeignKey('webhook_endpoints.id', ondelete='CASCADE'), nullable=False),
            sa.Column('integration_id', sa.String(length=32), sa.ForeignKey('integrations.id', ondelete='CASCADE'), nullable=False),
            sa.Column('org_id', sa.String(length=32), sa.ForeignKey('organizations.id'), nullable=False),
            sa.Column('event_id', sa.String(length=64), nullable=False),
            sa.Column('event_type', sa.String(length=50), nullable=False),
            sa.Column('entity_type', sa.String(length=50), nullable=False),
            sa.Column('entity_id', sa.String(length=64), nullable=False),
            sa.Column('payload_json', sa.Text(), nullable=False),
            sa.Column('attempt_count', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('status', sa.String(length=32), nullable=False, server_default='pending'),
            sa.Column('last_http_status', sa.Integer(), nullable=True),
            sa.Column('last_error', sa.Text(), nullable=True),
            sa.Column('next_retry_at', sa.DateTime(), nullable=True),
            sa.Column('delivered_at', sa.DateTime(), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        for col in ('webhook_endpoint_id', 'integration_id', 'org_id', 'event_type', 'entity_id', 'status', 'next_retry_at'):
            op.create_index(f'ix_webhook_deliveries_{col}', 'webhook_deliveries', [col])
        op.create_index('ix_webhook_deliveries_event_id', 'webhook_deliveries', ['event_id'], unique=True)

    # 4. inbound_idempotency_records
    if 'inbound_idempotency_records' not in tables:
        op.create_table(
            'inbound_idempotency_records',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('integration_id', sa.String(length=32), sa.ForeignKey('integrations.id', ondelete='CASCADE'), nullable=False),
            sa.Column('org_id', sa.String(length=32), sa.ForeignKey('organizations.id'), nullable=False),
            sa.Column('idempotency_key', sa.String(length=128), nullable=False),
            sa.Column('external_ref', sa.String(length=100), nullable=True),
            sa.Column('request_hash', sa.String(length=64), nullable=False),
            sa.Column('requirement_id', sa.String(length=32), sa.ForeignKey('requirements.id'), nullable=True),
            sa.Column('rfq_id', sa.String(length=32), sa.ForeignKey('rfqs.id'), nullable=True),
            sa.Column('response_status', sa.Integer(), nullable=False),
            sa.Column('response_body', sa.Text(), nullable=False),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index('ix_inbound_idempotency_records_integration_id', 'inbound_idempotency_records', ['integration_id'])
        op.create_index('ix_inbound_idempotency_records_org_id', 'inbound_idempotency_records', ['org_id'])
        op.create_index('ix_inbound_idempotency_records_external_ref', 'inbound_idempotency_records', ['external_ref'])
        op.create_index('uq_inbound_idem_intg_key', 'inbound_idempotency_records', ['integration_id', 'idempotency_key'], unique=True)

    # 5. external_vendor_references
    if 'external_vendor_references' not in tables:
        op.create_table(
            'external_vendor_references',
            sa.Column('id', sa.String(length=32), primary_key=True),
            sa.Column('org_id', sa.String(length=32), sa.ForeignKey('organizations.id'), nullable=False),
            sa.Column('integration_id', sa.String(length=32), sa.ForeignKey('integrations.id', ondelete='CASCADE'), nullable=True),
            sa.Column('external_vendor_ref', sa.String(length=100), nullable=False),
            sa.Column('vendor_name', sa.String(length=255), nullable=False),
            sa.Column('contact_hint', sa.String(length=255), nullable=True),
            sa.Column('shadow_vendor_id', sa.String(length=32), sa.ForeignKey('vendors.id'), nullable=False),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index('ix_external_vendor_references_org_id', 'external_vendor_references', ['org_id'])
        op.create_index('ix_external_vendor_references_integration_id', 'external_vendor_references', ['integration_id'])
        op.create_index('ix_external_vendor_references_shadow_vendor_id', 'external_vendor_references', ['shadow_vendor_id'])
        op.create_index('uq_ext_vendor_org_ref', 'external_vendor_references', ['org_id', 'external_vendor_ref'], unique=True)

    # 6. Extend requirements, rfqs, quotes, quote_line_items
    if 'requirements' in tables:
        req_cols = {c['name'] for c in inspector.get_columns('requirements')}
        if 'integration_id' not in req_cols:
            with op.batch_alter_table('requirements') as batch_op:
                batch_op.add_column(sa.Column('integration_id', sa.String(length=32), nullable=True))
                batch_op.create_foreign_key('fk_req_integration_id', 'integrations', ['integration_id'], ['id'])
            op.create_index('ix_requirements_integration_id', 'requirements', ['integration_id'])

    if 'rfqs' in tables:
        rfq_cols = {c['name'] for c in inspector.get_columns('rfqs')}
        with op.batch_alter_table('rfqs') as batch_op:
            if 'revision' not in rfq_cols:
                batch_op.add_column(sa.Column('revision', sa.Integer(), nullable=False, server_default='1'))
            if 'parent_rfq_id' not in rfq_cols:
                batch_op.add_column(sa.Column('parent_rfq_id', sa.String(length=32), nullable=True))

    if 'quotes' in tables:
        q_cols = {c['name'] for c in inspector.get_columns('quotes')}
        if 'delivery_timeline' not in q_cols:
            with op.batch_alter_table('quotes') as batch_op:
                batch_op.add_column(sa.Column('delivery_timeline', sa.String(length=255), nullable=True))

    if 'quote_line_items' in tables:
        qli_cols = {c['name'] for c in inspector.get_columns('quote_line_items')}
        if 'brand' not in qli_cols:
            with op.batch_alter_table('quote_line_items') as batch_op:
                batch_op.add_column(sa.Column('brand', sa.String(length=255), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if 'quote_line_items' in tables:
        qli_cols = {c['name'] for c in inspector.get_columns('quote_line_items')}
        if 'brand' in qli_cols:
            with op.batch_alter_table('quote_line_items') as batch_op:
                batch_op.drop_column('brand')

    if 'quotes' in tables:
        q_cols = {c['name'] for c in inspector.get_columns('quotes')}
        if 'delivery_timeline' in q_cols:
            with op.batch_alter_table('quotes') as batch_op:
                batch_op.drop_column('delivery_timeline')

    if 'rfqs' in tables:
        rfq_cols = {c['name'] for c in inspector.get_columns('rfqs')}
        with op.batch_alter_table('rfqs') as batch_op:
            for col in ('parent_rfq_id', 'revision'):
                if col in rfq_cols:
                    batch_op.drop_column(col)

    if 'requirements' in tables:
        req_cols = {c['name'] for c in inspector.get_columns('requirements')}
        if 'integration_id' in req_cols:
            req_indexes = {i['name'] for i in inspector.get_indexes('requirements')}
            if 'ix_requirements_integration_id' in req_indexes:
                op.drop_index('ix_requirements_integration_id', table_name='requirements')
            req_fks = {fk['name'] for fk in inspector.get_foreign_keys('requirements') if fk.get('name')}
            with op.batch_alter_table('requirements') as batch_op:
                if 'fk_req_integration_id' in req_fks:
                    batch_op.drop_constraint('fk_req_integration_id', type_='foreignkey')
                batch_op.drop_column('integration_id')

    for tbl in ('external_vendor_references', 'inbound_idempotency_records', 'webhook_deliveries', 'webhook_endpoints'):
        if tbl in tables:
            op.drop_table(tbl)

    if 'integration_credentials' in tables:
        inc_cols = {c['name'] for c in inspector.get_columns('integration_credentials')}
        inc_indexes = {i['name'] for i in inspector.get_indexes('integration_credentials')}
        for ix in ('ix_integration_credentials_api_key_hash', 'ix_integration_credentials_key_prefix', 'ix_integration_credentials_integration_id'):
            if ix in inc_indexes:
                op.drop_index(ix, table_name='integration_credentials')
        inc_fks = {fk['name'] for fk in inspector.get_foreign_keys('integration_credentials') if fk.get('name')}
        with op.batch_alter_table('integration_credentials') as batch_op:
            if 'fk_inc_integration_id' in inc_fks:
                batch_op.drop_constraint('fk_inc_integration_id', type_='foreignkey')
            for col in ('revoked_at', 'last_used_at', 'created_by', 'api_key_hash', 'key_prefix', 'integration_id'):
                if col in inc_cols:
                    batch_op.drop_column(col)

    if 'integrations' in tables:
        op.drop_table('integrations')
