import sqlite3
import os

db_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "nanjilbuilds.db"))
print(f"Connecting to {db_path}...")
conn = sqlite3.connect(db_path)
cur = conn.cursor()

# Check if requirement_code column exists
cur.execute("PRAGMA table_info(requirements)")
columns = [col[1] for col in cur.fetchall()]
if "requirement_code" not in columns:
    print("Adding requirement_code column to requirements table...")
    cur.execute("ALTER TABLE requirements ADD COLUMN requirement_code VARCHAR(100)")
    conn.commit()
    print("Column added successfully.")
else:
    print("Column requirement_code already exists.")

# Backfill any requirements without requirement_code
cur.execute("SELECT id, created_at FROM requirements WHERE requirement_code IS NULL ORDER BY created_at ASC, id ASC")
rows = cur.fetchall()
print(f"Found {len(rows)} requirements needing backfill...")

counter = 1
for req_id, created_at in rows:
    code = f"REQ-20261127-{counter:03d}"
    cur.execute("UPDATE requirements SET requirement_code = ? WHERE id = ?", (code, req_id))
    counter += 1

conn.commit()

# Create unique index
cur.execute("CREATE UNIQUE INDEX IF NOT EXISTS ix_requirements_requirement_code ON requirements (requirement_code)")
conn.commit()
conn.close()
print(f"Migration completed successfully. Backfilled {counter - 1} records.")
