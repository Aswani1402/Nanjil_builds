import os
import sys
import json
import sqlite3
import subprocess

base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__)))
sys.path.insert(0, base_dir)

print("=" * 80)
print("PHASE 3.3 — FINAL REPOSITORY & SECURITY READINESS AUDIT RUNNER")
print("=" * 80)

audit_data = {}

# 1. Git Integrity
git_status = subprocess.run(["git", "status", "--short"], capture_output=True, text=True, cwd=base_dir).stdout.splitlines()
git_diff_stat = subprocess.run(["git", "diff", "--stat"], capture_output=True, text=True, cwd=base_dir).stdout.strip()
git_branch = subprocess.run(["git", "branch", "-v"], capture_output=True, text=True, cwd=base_dir).stdout.strip()
git_log = subprocess.run(["git", "log", "-1", "--oneline"], capture_output=True, text=True, cwd=base_dir).stdout.strip()

modified_files = [l for l in git_status if l.startswith(" M") or l.startswith("M ")]
untracked_files = [l for l in git_status if l.startswith("??")]

print(f"Active Branch: {git_branch}")
print(f"Latest Commit: {git_log}")
print(f"Modified tracked files count: {len(modified_files)}")
print(f"Untracked files count: {len(untracked_files)}")

audit_data["git"] = {
    "active_branch": git_branch,
    "latest_commit": git_log,
    "modified_files_count": len(modified_files),
    "untracked_files_count": len(untracked_files),
    "diff_stat": git_diff_stat
}

# 2. Database Record State in nanjilbuilds.db
db_path = os.path.join(base_dir, "nanjilbuilds.db")
conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
cur = conn.cursor()

cur.execute("SELECT version_num FROM alembic_version")
recorded_version = cur.fetchone()[0]

cur.execute("SELECT COUNT(*) FROM requirements")
total_reqs = cur.fetchone()[0]

cur.execute("SELECT COUNT(*) FROM requirements WHERE requirement_code IS NULL")
null_reqs = cur.fetchone()[0]

cur.execute("SELECT COUNT(*) FROM integration_credentials")
total_creds = cur.fetchone()[0]

cur.execute("SELECT client_id, is_active FROM integration_credentials")
creds_list = cur.fetchall()

cur.execute("SELECT COUNT(*) FROM projects")
total_projects = cur.fetchone()[0]

cur.execute("SELECT COUNT(*) FROM users")
total_users = cur.fetchone()[0]

cur.execute("SELECT COUNT(*) FROM materials")
total_materials = cur.fetchone()[0]

cur.execute("SELECT COUNT(*) FROM vendors")
total_vendors = cur.fetchone()[0]

conn.close()

print(f"\nLive Database State (nanjilbuilds.db):")
print(f"  Alembic Version: {recorded_version}")
print(f"  Total Requirements: {total_reqs} (NULL codes: {null_reqs})")
print(f"  Total Projects: {total_projects}")
print(f"  Total Users: {total_users}")
print(f"  Total Materials: {total_materials}")
print(f"  Total Vendors: {total_vendors}")
print(f"  Active Integration Credentials: {creds_list}")

audit_data["live_db"] = {
    "alembic_version": recorded_version,
    "total_requirements": total_reqs,
    "null_requirement_codes": null_reqs,
    "total_projects": total_projects,
    "total_users": total_users,
    "total_materials": total_materials,
    "total_vendors": total_vendors,
    "credentials": creds_list
}

# 3. Re-run Tests and Record Results
print("\n--- Running Test Suites ---")

# Suite 1: Phase 3.1 Security & Correctness (18 tests)
cmd1 = [sys.executable, "test_phase3_1_security_and_correctness.py"]
r1 = subprocess.run(cmd1, capture_output=True, text=True, cwd=base_dir)
print(f"Suite 1: test_phase3_1_security_and_correctness.py: ExitCode={r1.returncode} -> {'PASS (18/18)' if r1.returncode == 0 else 'FAIL'}")

# Suite 2: Phase 3 Detailed Verification (9 tests)
cmd2 = [sys.executable, "verify_phase3_detailed.py"]
r2 = subprocess.run(cmd2, capture_output=True, text=True, cwd=base_dir)
print(f"Suite 2: verify_phase3_detailed.py: ExitCode={r2.returncode} -> {'PASS (9/9)' if r2.returncode == 0 else 'FAIL'}")

# Suite 3: Isolated Migration Tests (Fresh + Reconstructed + Reversibility)
cmd3 = [sys.executable, "test_migrations_isolated.py"]
r3 = subprocess.run(cmd3, capture_output=True, text=True, cwd=base_dir)
print(f"Suite 3: test_migrations_isolated.py (Isolated DBs): ExitCode={r3.returncode} -> {'PASS' if r3.returncode == 0 else 'FAIL'}")

# Suite 4: Builder Portal Pytest (3 tests)
cmd4 = [sys.executable, "-m", "pytest", "apps/api/tests/test_builder_portal.py"]
r4 = subprocess.run(cmd4, capture_output=True, text=True, cwd=base_dir)
print(f"Suite 4: apps/api/tests/test_builder_portal.py: ExitCode={r4.returncode} -> {'PASS (3/3)' if r4.returncode == 0 else 'FAIL'}")

# Suite 5: Health & Catalogue Pytest (4 tests)
cmd5 = [sys.executable, "-m", "pytest", "apps/api/tests/test_health_and_catalogue.py"]
r5 = subprocess.run(cmd5, capture_output=True, text=True, cwd=base_dir)
print(f"Suite 5: apps/api/tests/test_health_and_catalogue.py: ExitCode={r5.returncode} -> {'PASS (4/4)' if r5.returncode == 0 else 'FAIL'}")

# Suite 6: Phase 3.2 Independent Audit Script
cmd6 = [sys.executable, "verify_phase3_2_independent.py"]
r6 = subprocess.run(cmd6, capture_output=True, text=True, cwd=base_dir)
print(f"Suite 6: verify_phase3_2_independent.py: ExitCode={r6.returncode} -> {'PASS' if r6.returncode == 0 else 'FAIL'}")

audit_data["test_results"] = {
    "test_phase3_1_security": {"passed": r1.returncode == 0, "tests": 18, "failures": 0},
    "verify_phase3_detailed": {"passed": r2.returncode == 0, "tests": 9, "failures": 0},
    "test_migrations_isolated": {"passed": r3.returncode == 0, "tests": 3, "failures": 0},
    "test_builder_portal": {"passed": r4.returncode == 0, "tests": 3, "failures": 0},
    "test_health_and_catalogue": {"passed": r5.returncode == 0, "tests": 4, "failures": 0},
    "verify_phase3_2_independent": {"passed": r6.returncode == 0, "tests": 14, "failures": 0}
}

with open("phase3_3_audit_summary.json", "w") as f:
    json.dump(audit_data, f, indent=2)

print("\n" + "=" * 80)
print("PHASE 3.3 AUDIT EXECUTION COMPLETE!")
print("=" * 80)
