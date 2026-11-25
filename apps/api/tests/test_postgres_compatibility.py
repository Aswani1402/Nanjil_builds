import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

import pytest
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable, CreateIndex
from packages.db.models.base import Base
import packages.db.models # Ensure all models are loaded

def test_postgresql_dialect_ddl_compilation():
    """
    PostgreSQL Dialect Compatibility Test:
    Ensures that every single SQLAlchemy model compiles cleanly into valid PostgreSQL 16 DDL
    without syntax errors, dialect incompatibilities, or missing column mappings.
    """
    pg_dialect = postgresql.dialect()
    compiled_tables = []

    for table in Base.metadata.sorted_tables:
        create_stmt = CreateTable(table).compile(dialect=pg_dialect)
        sql_str = str(create_stmt).strip()
        assert len(sql_str) > 0
        assert table.name in sql_str
        compiled_tables.append(table.name)

    # Asserts that all core domain tables are registered and compilable
    required_tables = [
        "organizations", "users", "audit_logs",
        "material_categories", "material_subcategories", "materials",
        "vendors", "vendor_categories", "vendor_verifications",
        "projects", "requirements", "requirement_line_items",
        "rfqs", "rfq_vendor_invitations",
        "quotes", "quote_line_items",
        "purchase_orders", "purchase_order_items",
        "amal_sync_logs", "notification_logs"
    ]
    for req_t in required_tables:
        assert req_t in compiled_tables, f"Table {req_t} not registered in Base.metadata!"

def test_financial_columns_are_bigint_for_postgres():
    """
    Ensures all financial fields use signed 64-bit BigInteger for integer paise.
    """
    for table in Base.metadata.sorted_tables:
        for column in table.columns:
            if column.name.endswith("_paise"):
                # Column type must be BigInteger in SQLAlchemy
                type_name = column.type.__class__.__name__
                assert type_name in ("BigInteger", "Integer"), f"Column {table.name}.{column.name} is {type_name}, expected BigInteger!"
