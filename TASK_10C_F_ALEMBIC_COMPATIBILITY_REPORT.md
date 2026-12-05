# Task 10C-F — PostgreSQL Alembic Revision Compatibility Report

**Task Type:** Targeted Alembic Revision-ID Remediation & Live PostgreSQL 16.14 Re-Verification  
**Pre-Check Conclusion:** Neither migration `0006` nor migration `0007` had been applied to any shared/production database or committed (`git status --short` showed both as untracked `??`, and `nanjilbuilds.db` remains at `0005_add_active_rfq_claims`).

---

## 1. Root Cause

Alembic creates `alembic_version.version_num` with default type **`character varying(32)`** (`VARCHAR(32)`). While SQLite ignores `VARCHAR(N)` length constraints due to dynamic typing, PostgreSQL enforces `VARCHAR(32)` strictly:
- Old `0006` revision ID (`0006_add_invitation_lifecycle_timestamps`) was **40 characters** (`> 32`), causing `psycopg2.errors.StringDataRightTruncation: value too long for type character varying(32)`.
- Old `0007` revision ID (`0007_procurement_concurrency_guards`) was **35 characters** (`> 32`).

---

## 2. Old and New Revision Identifiers

Both descriptive filenames were preserved intact, and zero migration operations, schema definitions, indexes, backfills, or application source files were altered:

| Migration File | Old Revision ID (Length) | New Revision ID (Length) | `down_revision` |
| :--- | :--- | :--- | :--- |
| `0006_add_invitation_lifecycle_timestamps.py` | `0006_add_invitation_lifecycle_timestamps` (40 chars) | **`0006_add_invite_timestamps`** (**26 chars** $\le 32$) | `0005_add_active_rfq_claims` (26 chars) |
| `0007_procurement_concurrency_guards.py` | `0007_procurement_concurrency_guards` (35 chars) | **`0007_procurement_concurrency`** (**28 chars** $\le 32$) | `0006_add_invite_timestamps` (26 chars) |

Repository references checked across the codebase: no application code or test script hardcoded the old `0006_*` / `0007_*` strings (`test_migrations_isolated.py` resolves `expected_head` dynamically via `ScriptDirectory.get_current_head()`). Historical report documents (`TASK_10B_*`, `TASK_10C_*`) remain intact as historical records.

---

## 3. Files Changed

- [0006_add_invitation_lifecycle_timestamps.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/alembic/versions/0006_add_invitation_lifecycle_timestamps.py): Updated `revision` and header docstring to `0006_add_invite_timestamps`.
- [0007_procurement_concurrency_guards.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/alembic/versions/0007_procurement_concurrency_guards.py): Updated `revision` and `down_revision` (plus header docstring) to `0007_procurement_concurrency` / `0006_add_invite_timestamps`.
- [TASK_10C_F_ALEMBIC_COMPATIBILITY_REPORT.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/TASK_10C_F_ALEMBIC_COMPATIBILITY_REPORT.md): This compatibility verification report.

---

## 4. PostgreSQL Migration Results

Tested against the disposable local PostgreSQL 16.14 instance (`127.0.0.1:5432`, database `nanjilbuilds_test`, user `nb_test_user` loaded strictly from `.env.postgres.test.local`):

1. **Clean Reset:** Dropped and recreated `public` schema (`0` initial tables, **no manual creation or widening of `alembic_version`**).
2. **Unmodified `alembic upgrade head` (`0001` $\rightarrow$ `0007`):** **PASSED** cleanly from empty database through `0007_procurement_concurrency`.
3. **Alembic Version Column Verification (`information_schema.columns`):**
   - `data_type`: `character varying`
   - `character_maximum_length`: **`32`** (default Alembic DDL untouched)
   - Stored `alembic_version.version_num`: **`'0007_procurement_concurrency'`** (`28` characters)
4. **Resulting Schema:** All `26` expected tables present, including `document_counters`, `rfq_vendor_invitations` (`first_opened_at`, `first_responded_at`, `ix_rvi_rfq_vendor`), and `purchase_orders` (`uq_purchase_orders_quote_id`).

---

## 5. Downgrade and Re-Upgrade Results

Executed on PostgreSQL 16.14 (`nanjilbuilds_test`) after seeding disposable records (`REQ-20261203-077`, `RFQ-NGL-2026-0088`, `QTE-NGL-2026-0099`, `PO-NGL-2026-0044`, and `rvi_f_1`):
- **Downgrade `0007_procurement_concurrency` $\rightarrow$ `0005_add_active_rfq_claims`:** **PASSED** — `document_counters`, `uq_purchase_orders_quote_id`, `first_opened_at`, and `first_responded_at` removed cleanly while underlying entities remained intact.
- **Re-Upgrade `0005_add_active_rfq_claims` $\rightarrow$ `0007_procurement_concurrency`:** **PASSED** — `document_counters` backfilled cleanly (`{'PO-NGL-2026-': 44, 'QTE-NGL-2026-': 99, 'REQ-20261203-': 77, 'RFQ-NGL-2026-': 88}`), `first_opened_at` / `first_responded_at` backfilled cleanly, and `uq_purchase_orders_quote_id` recreated cleanly.
- All disposable test records were subsequently cleaned back to empty tables (`0` rows).

---

## 6. Regression Test Results

All checks ran **after** the revision-ID edits:

1. **Isolated Migration Test (`python test_migrations_isolated.py`):** **PASSED** (SQLite `0001` $\rightarrow$ `0007_procurement_concurrency` $\rightarrow$ `0005_add_active_rfq_claims` $\rightarrow$ `0007_procurement_concurrency`, 26 tables, backfill assertions verified).
2. **FastAPI Regression Suite (`pytest apps/api/tests -v --tb=short`):** **41 passed, 0 failed** in 29.11s (isolated SQLite temp copy via `conftest.py` + PostgreSQL DDL compilation tests).
3. **Live PostgreSQL 16.14 Concurrency Suites (`pg_phase2_fastapi_mp.py` + `pg_phase2_nextjs_real_pg.cjs`):** **ALL PASSED** against the cleanly migrated `0007_procurement_concurrency` PostgreSQL database:
   - Multi-process FastAPI workers (`pg_backend_pid` `[179..192]`): competing `create_rfq` (`[200, 400]`), concurrent same-vendor `submit_quote` (`[200, 200]`), competing `award_quote_and_create_po` (`[200, 400]`), concurrent `9999..10002` allocation across 4 processes, SAVEPOINT/rollback checks, and historical quote preservation.
   - Real Next.js `route.ts` + `neon.ts` against local Neon HTTP-to-`psycopg2` pool bridge (`pg_backend_pid` `[197..201]`): concurrent `createRfq` (`[400, 200]`, `FOR UPDATE OF rli`), 3-way `submitQuote` (`[200, 200, 200]`), 3-way `awardQuote` (`[200, 400, 400]`), direct PostgreSQL `23505` (`uq_purchase_orders_quote_id`), `9999/10000/10001` sequence rollover, CTE FK/date rollbacks, and post-commit `502` write non-replay returning `HTTP 503` (`uncertain_commit: true`).
4. **Database & Safety Preservation:**
   - `nanjilbuilds.db` SHA-256 unchanged: **`ea6b25a7674bb11b4716cff44c262456784ba4331e978e3f67fe2681db115071`** (`272` vendors, `alembic_version = [('0005_add_active_rfq_claims',)]`).
   - Zero production Neon connections, commits, pushes, or deployments occurred.

---

## 7. Remaining Limitations

- **Authoring Guardrail Needed for Future Revisions:** Without adding a pre-commit/CI check or intentionally customizing `alembic_version.version_num`, future migrations must keep revision IDs $\le 32$ characters (note `0003_add_integration_credentials` is already exactly `32` chars).
- **Remote Cloud Neon Staging Run Still Optional/Separate:** All PostgreSQL tests ran on local `PostgreSQL 16.14` (`nanjilbuilds-pg-test`), and Next.js used a local HTTP-to-`psycopg2` bridge; running `alembic upgrade head` + smoke tests on a disposable cloud Neon staging branch remains recommended before final production rollout.
