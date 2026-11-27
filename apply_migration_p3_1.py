import os
import sys
import sqlite3

base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__)))
sys.path.insert(0, base_dir)

from alembic.config import Config
from alembic import command
from packages.db.models.base import generate_ulid

db_path = os.path.join(base_dir, "nanjilbuilds.db")
print(f"Connecting to live database: {db_path}")

conn = sqlite3.connect(db_path)
cur = conn.cursor()

# 1. Verify requirements has requirement_code
cur.execute("PRAGMA table_info(requirements)")
cols = [r[1] for r in cur.fetchall()]
assert "requirement_code" in cols, "requirement_code column missing from requirements table"

# 2. Check if alembic_version table exists
cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='alembic_version'")
has_version_table = cur.fetchone() is not None

if not has_version_table:
    print("Creating alembic_version table and stamping 0002_add_requirement_code...")
    cur.execute("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL, CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num))")
    cur.execute("INSERT INTO alembic_version (version_num) VALUES ('0002_add_requirement_code')")
    conn.commit()
else:
    cur.execute("SELECT version_num FROM alembic_version")
    row = cur.fetchone()
    print(f"Current alembic_version: {row}")
    if not row:
        cur.execute("INSERT INTO alembic_version (version_num) VALUES ('0002_add_requirement_code')")
        conn.commit()

conn.close()

# 3. Run alembic upgrade head to apply 0003_add_integration_credentials
print("Applying migration 0003_add_integration_credentials via Alembic...")
alembic_ini_path = os.path.join(base_dir, "packages", "db", "alembic.ini")
alembic_cfg = Config(alembic_ini_path)
alembic_cfg.set_main_option("script_location", os.path.join(base_dir, "packages", "db", "alembic"))
alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_path}")

command.upgrade(alembic_cfg, "head")
print("SUCCESS: Alembic upgrade head complete on nanjilbuilds.db!")

# 4. Provision initial integration credential for Org A (Kanyakumari Builders)
conn = sqlite3.connect(db_path)
cur = conn.cursor()

cur.execute("SELECT org_id FROM users WHERE email='buyer@kbuilders.in'")
org_a_row = cur.fetchone()
assert org_a_row, "Builder user buyer@kbuilders.in not found"
org_a_id = org_a_row[0]

# Check if credential already exists
cur.execute("SELECT id FROM integration_credentials WHERE client_id='amal_client_kbuild_01'")
existing_cred = cur.fetchone()
if not existing_cred:
    test_key_id = "amal_client_kbuild_01"
    # Use a secure random test secret for local test suite
    test_secret = "kbuild_sec_test_7f9a2b8e4d1c5036"
    inc_id = generate_ulid("inc")
    cur.execute(
        "INSERT INTO integration_credentials (id, org_id, integration_name, client_id, secret_key, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
        (inc_id, org_a_id, "amal", test_key_id, test_secret)
    )
    conn.commit()
    print(f"Provisioned test IntegrationCredential for Org {org_a_id}: Key ID = {test_key_id}")
else:
    print("IntegrationCredential for amal_client_kbuild_01 already present.")

# Check if there is another builder organization for multi-tenant cross-org testing
cur.execute("SELECT id, name FROM organizations WHERE org_type='builder' AND id != ? LIMIT 1", (org_a_id,))
org_b_row = cur.fetchone()
if not org_b_row:
    # Create Org B for multi-tenant isolation testing if not exists
    org_b_id = generate_ulid("org")
    cur.execute("INSERT INTO organizations (id, name, slug, org_type, is_active, created_at, updated_at) VALUES (?, 'Marcellin Infra Ltd', 'marcellin-infra', 'builder', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)", (org_b_id,))
    # Create a project for Org B
    proj_b_id = generate_ulid("prj")
    cur.execute("INSERT INTO projects (id, org_id, name, project_code, site_address, town, pincode, budget_paise, status, created_at, updated_at) VALUES (?, ?, 'Marcellin Commercial Hub', 'NB-2026-9001', 'Colachel Road, Thuckalay', 'Thuckalay', '629175', 500000000, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)", (proj_b_id, org_b_id))
    # Create an integration credential for Org B
    inc_b_id = generate_ulid("inc")
    cur.execute("INSERT INTO integration_credentials (id, org_id, integration_name, client_id, secret_key, is_active, created_at, updated_at) VALUES (?, ?, 'amal', 'amal_client_marcellin_02', 'marcellin_sec_test_a1b2c3d4e5f6', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)", (inc_b_id, org_b_id))
    conn.commit()
    print(f"Provisioned Org B ({org_b_id}), Project ({proj_b_id}), and Credential (amal_client_marcellin_02) for cross-tenant testing.")
else:
    org_b_id = org_b_row[0]
    cur.execute("SELECT id FROM integration_credentials WHERE client_id='amal_client_marcellin_02'")
    if not cur.fetchone():
        inc_b_id = generate_ulid("inc")
        cur.execute("INSERT INTO integration_credentials (id, org_id, integration_name, client_id, secret_key, is_active, created_at, updated_at) VALUES (?, ?, 'amal', 'amal_client_marcellin_02', 'marcellin_sec_test_a1b2c3d4e5f6', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)", (inc_b_id, org_b_id))
        conn.commit()
        print("Provisioned Org B integration credential.")

conn.close()
print("Migration and setup completed successfully.")
