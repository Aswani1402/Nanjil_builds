import os
import sys
import tempfile
import sqlite3

# Set up paths
base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__)))
sys.path.insert(0, base_dir)

from alembic.config import Config
from alembic import command

# Create temporary database
temp_fd, temp_db_path = tempfile.mkstemp(suffix=".db")
os.close(temp_fd)

try:
    print(f"Testing migrations on fresh isolated DB: {temp_db_path}")
    alembic_ini_path = os.path.join(base_dir, "packages", "db", "alembic.ini")
    alembic_cfg = Config(alembic_ini_path)
    alembic_cfg.set_main_option("script_location", os.path.join(base_dir, "packages", "db", "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite:///{temp_db_path}")

    # 1. Test upgrade head on empty DB
    print("Running: alembic upgrade head...")
    command.upgrade(alembic_cfg, "head")
    print("SUCCESS: alembic upgrade head passed on fresh DB!")

    # Verify tables created
    conn = sqlite3.connect(temp_db_path)
    cur = conn.cursor()
    tables = [row[0] for row in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
    print(f"Tables created ({len(tables)}): {sorted(tables)}")
    assert "requirements" in tables
    assert "integration_credentials" in tables
    assert "amal_sync_logs" in tables
    assert "rfq_line_items" in tables

    # Check requirement_code column
    cur.execute("PRAGMA table_info(requirements)")
    req_cols = [r[1] for r in cur.fetchall()]
    assert "requirement_code" in req_cols
    print("requirements.requirement_code verified present.")

    # Check amal_sync_logs org_id column
    cur.execute("PRAGMA table_info(amal_sync_logs)")
    sync_cols = [r[1] for r in cur.fetchall()]
    assert "org_id" in sync_cols
    print("amal_sync_logs.org_id verified present.")

    # Check rfq_line_items columns
    cur.execute("PRAGMA table_info(rfq_line_items)")
    rfqi_cols = [r[1] for r in cur.fetchall()]
    assert "requirement_line_item_id" in rfqi_cols
    print("rfq_line_items columns verified present.")

    # Check alembic_version
    cur.execute("SELECT version_num FROM alembic_version")
    current_ver = cur.fetchone()[0]
    print(f"alembic_version current revision: {current_ver}")
    assert current_ver == "0004_add_rfq_line_items"
    conn.close()

    # 2. Test downgrade to 0003 and then re-upgrade
    print("Running: alembic downgrade 0003_add_integration_credentials...")
    command.downgrade(alembic_cfg, "0003_add_integration_credentials")
    print("SUCCESS: downgraded to 0003!")

    print("Running: alembic upgrade head...")
    command.upgrade(alembic_cfg, "head")
    print("SUCCESS: re-upgraded to head!")

    print("\nALL ISOLATED MIGRATION TESTS PASSED CLEANLY!")

finally:
    if os.path.exists(temp_db_path):
        os.remove(temp_db_path)
