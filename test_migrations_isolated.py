import os
import sqlite3
import sys
import tempfile
from pathlib import Path

# Set up paths
base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__)))
sys.path.insert(0, base_dir)

# Create temporary isolated SQLite database BEFORE importing packages.db or alembic.env
temp_fd, temp_db_path = tempfile.mkstemp(suffix=".db")
os.close(temp_fd)
isolated_url = f"sqlite:///{temp_db_path}"
resolved_test_db = Path(temp_db_path).resolve()
assert resolved_test_db.parent == Path(tempfile.gettempdir()).resolve(), (
    f"Expected a disposable temp database, got: {resolved_test_db}"
)

# Explicitly override every database URL alias before importing the migration
# environment. No dotenv-loaded or process-inherited Neon value may win.
for db_env_key in (
    "DATABASE_URL",
    "DATABASE_URL_UNPOOLED",
    "DIRECT_URL",
    "POSTGRES_URL",
    "POSTGRES_URL_NON_POOLING",
    "NEON_DATABASE_URL",
    "NEON_POSTGRES_URL",
):
    os.environ[db_env_key] = isolated_url

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory

conn = None
try:
    print(f"Testing migrations on fresh isolated DB: {temp_db_path}")
    alembic_ini_path = os.path.join(base_dir, "packages", "db", "alembic.ini")
    alembic_cfg = Config(alembic_ini_path)
    alembic_cfg.set_main_option("script_location", os.path.join(base_dir, "packages", "db", "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", isolated_url)

    script_dir = ScriptDirectory.from_config(alembic_cfg)
    expected_head = script_dir.get_current_head()
    assert expected_head is not None

    # 1. Test upgrade head on fresh DB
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
    assert "active_rfq_line_item_claims" in tables
    assert "rfq_vendor_invitations" in tables

    # Check requirement_code column (0002)
    cur.execute("PRAGMA table_info(requirements)")
    req_cols = [r[1] for r in cur.fetchall()]
    assert "requirement_code" in req_cols

    # Check amal_sync_logs org_id column (0003)
    cur.execute("PRAGMA table_info(amal_sync_logs)")
    sync_cols = [r[1] for r in cur.fetchall()]
    assert "org_id" in sync_cols

    # Check rfq_line_items columns (0004)
    cur.execute("PRAGMA table_info(rfq_line_items)")
    rfqi_cols = [r[1] for r in cur.fetchall()]
    assert "requirement_line_item_id" in rfqi_cols

    # Check 0005 active_rfq_line_item_claims columns
    cur.execute("PRAGMA table_info(active_rfq_line_item_claims)")
    claim_cols = [r[1] for r in cur.fetchall()]
    assert "requirement_line_item_id" in claim_cols
    assert "rfq_id" in claim_cols

    # Check 0006 invitation lifecycle columns
    cur.execute("PRAGMA table_info(rfq_vendor_invitations)")
    inv_cols = [r[1] for r in cur.fetchall()]
    assert "first_opened_at" in inv_cols
    assert "first_responded_at" in inv_cols

    # Verify alembic_version dynamically against current head
    cur.execute("SELECT version_num FROM alembic_version")
    current_ver = cur.fetchone()[0]
    print(f"alembic_version current revision: {current_ver} (expected head: {expected_head})")
    assert current_ver == expected_head
    conn.close()
    conn = None

    # 2. Test downgrade to 0005 -> verify 0006 columns removed safely, then re-upgrade to head
    print("Running: alembic downgrade 0005_add_active_rfq_claims...")
    command.downgrade(alembic_cfg, "0005_add_active_rfq_claims")

    conn = sqlite3.connect(temp_db_path)
    cur = conn.cursor()
    cur.execute("SELECT version_num FROM alembic_version")
    assert cur.fetchone()[0] == "0005_add_active_rfq_claims"
    cur.execute("PRAGMA table_info(rfq_vendor_invitations)")
    inv_cols_down = [r[1] for r in cur.fetchall()]
    assert "first_opened_at" not in inv_cols_down
    assert "first_responded_at" not in inv_cols_down

    # Seed legacy invitations at revision 0005 to verify 0006 upgrade backfill
    cur.execute(
        "INSERT INTO organizations (id, name, slug, org_type, is_active, created_at, updated_at) "
        "VALUES ('org_mig', 'Mig Builder', 'mig-builder', 'builder', 1, '2026-11-01 10:00:00', '2026-11-01 10:00:00')"
    )
    cur.execute(
        "INSERT INTO projects (id, org_id, name, project_code, site_address, town, pincode, budget_paise, status, created_at, updated_at) "
        "VALUES ('prj_mig', 'org_mig', 'Proj', 'PRJ-MIG', 'Addr', 'Nagercoil', '629001', 1000, 'active', '2026-11-01 10:00:00', '2026-11-01 10:00:00')"
    )
    cur.execute(
        "INSERT INTO users (id, org_id, email, hashed_password, full_name, role, is_active, is_verified, created_at, updated_at) "
        "VALUES ('usr_mig', 'org_mig', 'mig@t.in', 'x', 'Buyer', 'buyer', 1, 1, '2026-11-01 10:00:00', '2026-11-01 10:00:00')"
    )
    cur.execute(
        "INSERT INTO requirements (id, requirement_code, org_id, project_id, title, source, status, delivery_address, created_by, created_at, updated_at) "
        "VALUES ('req_mig', 'REQ-MIG', 'org_mig', 'prj_mig', 'Req', 'portal', 'rfq_created', 'Addr', 'usr_mig', '2026-11-01 10:00:00', '2026-11-01 10:00:00')"
    )
    cur.execute(
        "INSERT INTO rfqs (id, org_id, requirement_id, rfq_number, status, created_at, updated_at) "
        "VALUES ('rfq_mig', 'org_mig', 'req_mig', 'RFQ-MIG', 'open', '2026-11-01 10:00:00', '2026-11-01 10:00:00')"
    )
    for vid in ("vnd_mig_1", "vnd_mig_2", "vnd_mig_3"):
        cur.execute(
            "INSERT INTO vendors (id, name, phone, town, pincode, district, state, verification_status, is_verified, whatsapp_opt_in, created_at, updated_at) "
            "VALUES (?, ?, '9842100001', 'Nagercoil', '629001', 'Kanyakumari', 'Tamil Nadu', 'verified', 1, 1, '2026-11-01 10:00:00', '2026-11-01 10:00:00')",
            (vid, vid),
        )
    cur.execute(
        "INSERT INTO rfq_vendor_invitations (id, rfq_id, vendor_id, status, created_at, updated_at) "
        "VALUES ('rvi_m1', 'rfq_mig', 'vnd_mig_1', 'invited', '2026-11-01 10:00:00', '2026-11-01 10:00:00')"
    )
    cur.execute(
        "INSERT INTO rfq_vendor_invitations (id, rfq_id, vendor_id, status, created_at, updated_at) "
        "VALUES ('rvi_m2', 'rfq_mig', 'vnd_mig_2', 'viewed', '2026-11-01 10:00:00', '2026-11-01 11:00:00')"
    )
    cur.execute(
        "INSERT INTO rfq_vendor_invitations (id, rfq_id, vendor_id, status, created_at, updated_at) "
        "VALUES ('rvi_m3', 'rfq_mig', 'vnd_mig_3', 'quoted', '2026-11-01 10:00:00', '2026-11-01 12:00:00')"
    )
    conn.commit()
    conn.close()
    conn = None
    print("SUCCESS: downgraded to 0005_add_active_rfq_claims!")

    print("Running: alembic upgrade head...")
    command.upgrade(alembic_cfg, "head")

    conn = sqlite3.connect(temp_db_path)
    cur = conn.cursor()
    cur.execute("SELECT version_num FROM alembic_version")
    assert cur.fetchone()[0] == expected_head
    rows = {
        r[0]: r
        for r in cur.execute(
            "SELECT id, status, first_opened_at, first_responded_at FROM rfq_vendor_invitations"
        ).fetchall()
    }
    assert rows["rvi_m1"][2] is None and rows["rvi_m1"][3] is None
    assert rows["rvi_m2"][2] == "2026-11-01 11:00:00" and rows["rvi_m2"][3] is None
    assert rows["rvi_m3"][2] == "2026-11-01 12:00:00" and rows["rvi_m3"][3] == "2026-11-01 12:00:00"
    ver_cols = [r[1] for r in cur.execute("PRAGMA table_info(vendor_verifications)").fetchall()]
    assert "requested_by" in ver_cols and "reviewed_at" in ver_cols and "rejection_reason" in ver_cols
    vnd_cols = [r[1] for r in cur.execute("PRAGMA table_info(vendors)").fetchall()]
    assert "claimed_by_user_id" in vnd_cols and "claimed_at" in vnd_cols
    cur_tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
    assert "vendor_product_listings" in cur_tables
    assert "vendor_import_batches" in cur_tables
    assert "vendor_import_rows" in cur_tables
    req_cols_head = [r[1] for r in cur.execute("PRAGMA table_info(requirements)").fetchall()]
    assert "requirement_type" in req_cols_head and "instructions" in req_cols_head
    rli_cols_head = [r[1] for r in cur.execute("PRAGMA table_info(requirement_line_items)").fetchall()]
    assert "service_category_id" in rli_cols_head and "requirement_kind" in rli_cols_head
    assert "duration_text" in rli_cols_head and "capacity_or_workers" in rli_cols_head
    rfq_cols_head = [r[1] for r in cur.execute("PRAGMA table_info(rfqs)").fetchall()]
    assert "eligibility_mode" in rfq_cols_head and "eligibility_location" in rfq_cols_head
    assert "goods_receipt_notes" in cur_tables
    assert "goods_receipt_items" in cur_tables
    assert "po_invoices" in cur_tables
    assert "po_payments" in cur_tables
    po_cols_head = [r[1] for r in cur.execute("PRAGMA table_info(purchase_orders)").fetchall()]
    assert "expected_delivery_date" in po_cols_head and "acknowledged_at" in po_cols_head
    assert "webhook_scheduled_jobs" in cur_tables
    intg_cols_head = [r[1] for r in cur.execute("PRAGMA table_info(integrations)").fetchall()]
    assert "comparison_window_minutes" in intg_cols_head

    # 0016 WhatsApp foundation
    for wa_table in ("whatsapp_consents", "whatsapp_otps", "whatsapp_templates", "whatsapp_messages"):
        assert wa_table in cur_tables, wa_table

    # 0017 security hardening
    usr_cols_head = [r[1] for r in cur.execute("PRAGMA table_info(users)").fetchall()]
    assert "token_version" in usr_cols_head
    for sec_table in ("password_reset_tokens", "admin_2fa_challenges", "vendor_contact_enquiries"):
        assert sec_table in cur_tables, sec_table

    # 0018 approval tiers and controlled PO revisions
    org_cols_head = [r[1] for r in cur.execute("PRAGMA table_info(organizations)").fetchall()]
    assert "auto_approve_under_paise" in org_cols_head
    assert "second_approval_above_paise" in org_cols_head
    po_cols_head2 = [r[1] for r in cur.execute("PRAGMA table_info(purchase_orders)").fetchall()]
    assert "approval_status" in po_cols_head2 and "required_approvals" in po_cols_head2
    assert "purchase_order_approvals" in cur_tables
    assert "purchase_order_revisions" in cur_tables

    # 0019 trust levels (idempotent because 0001 materialises Base.metadata)
    vnd_cols_head = [r[1] for r in cur.execute("PRAGMA table_info(vendors)").fetchall()]
    assert "trust_level" in vnd_cols_head
    for mapping_table in ("vendor_materials", "vendor_services"):
        mapping_cols = [r[1] for r in cur.execute(f"PRAGMA table_info({mapping_table})").fetchall()]
        for review_col in ("reviewed_by", "reviewed_at", "reviewer_notes", "rejection_reason"):
            assert review_col in mapping_cols, (mapping_table, review_col)
    import_cols = [r[1] for r in cur.execute("PRAGMA table_info(vendor_import_batches)").fetchall()]
    for upload_col in ("storage_key", "storage_backend", "storage_content_type", "storage_size_bytes"):
        assert upload_col in import_cols, upload_col
    conn.close()
    conn = None
    print("SUCCESS: re-upgraded to head and verified 0006 backfill plus 0016-0021 schema!")

    print("\nALL ISOLATED MIGRATION TESTS PASSED CLEANLY!")

finally:
    if conn is not None:
        try:
            conn.close()
        except Exception:
            pass
    try:
        from packages.db.session import engine

        engine.dispose()
    except Exception:
        pass
    if os.path.exists(temp_db_path):
        try:
            os.remove(temp_db_path)
        except OSError:
            pass
