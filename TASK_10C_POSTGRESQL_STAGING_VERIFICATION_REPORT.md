# Task 10C — Disposable PostgreSQL Procurement Concurrency Verification Report

**Task Type:** Verification-Only (Live Disposable PostgreSQL 16.14 Audit)  
**Target:** Local disposable Docker PostgreSQL container (`nanjilbuilds-pg-test`), loaded solely from `.env.postgres.test.local` (never `.env.local` or production Neon).  
**Code Modifications:** Zero application source files modified; temporary test harnesses kept exclusively outside the repository in scratch storage.

---

## 1. PostgreSQL Environment Identity and Version

Verified before every migration and test script:
- **Host:** `127.0.0.1` (`127.0.0.1:5432->5432/tcp`, localhost-only)
- **Port:** `5432`
- **Database:** `nanjilbuilds_test` (started clean with `0` tables in `public` schema)
- **User:** `nb_test_user` (dedicated non-production local user; no passwords logged)
- **Container:** `nanjilbuilds-pg-test` (`postgres:16` local image `95206741a5b2`, `--pull=never`)
- **PostgreSQL Version:** `PostgreSQL 16.14 (Debian 16.14-1.pgdg13+1) on x86_64-pc-linux-gnu, compiled by gcc (Debian 14.2.0-19) 14.2.0, 64-bit`
- **Initial SQLite Baseline SHA-256 (`nanjilbuilds.db`):** `ea6b25a7674bb11b4716cff44c262456784ba4331e978e3f67fe2681db115071`

---

## 2. Migration Results (Phase 1)

### A. Unmodified `alembic upgrade head` (`0001` $\rightarrow$ `0007`) — **FAILED ON POSTGRESQL**
Running unmodified `alembic upgrade head` on empty `nanjilbuilds_test`:
- `0001_initial_schema` $\rightarrow$ `0005_add_active_rfq_claims` applied cleanly (`25` baseline tables created by `Base.metadata.create_all` in `0001`, plus `0002`–`0005`).
- **FAILURE AT `0006_add_invitation_lifecycle_timestamps`:**
  ```text
  sqlalchemy.exc.DataError: (psycopg2.errors.StringDataRightTruncation) value too long for type character varying(32)
  [SQL: UPDATE alembic_version SET version_num='0006_add_invitation_lifecycle_timestamps' WHERE alembic_version.version_num = '0005_add_active_rfq_claims']
  ```
- **Root Cause:** Alembic creates `alembic_version.version_num` as `VARCHAR(32)` by default. SQLite ignores `VARCHAR(32)` length limits, masking this bug in all SQLite migration tests. PostgreSQL strictly enforces `VARCHAR(32)`, rejecting both:
  - `0006_add_invitation_lifecycle_timestamps` (**40 chars**)
  - `0007_procurement_concurrency_guards` (**35 chars**)

### B. Schema, Constraints & Downgrade/Re-Upgrade Verification (With Widened `alembic_version.version_num VARCHAR(64)` in Disposable Test Harness Only)
To verify the DDL, backfill SQL, indexes, and downgrade logic of `0006` and `0007` on PostgreSQL 16.14:
- Pre-created `alembic_version (version_num VARCHAR(64))` inside `nanjilbuilds_test` and re-ran `0001` $\rightarrow$ `0007`: **SUCCEEDED** (`26` tables present).
- **Verified Key Tables, Unique Indexes & Foreign Keys:**
  - `requirements`: PK `['id']`, unique `ix_requirements_requirement_code`, FKs to `users`, `organizations`, `projects`.
  - `rfqs`: PK `['id']`, unique `ix_rfqs_rfq_number`, FKs to `organizations`, `requirements`.
  - `rfq_vendor_invitations`: PK `['id']`, columns include `first_opened_at`, `first_responded_at`, unique `ix_rvi_rfq_vendor (['rfq_id', 'vendor_id'])`, FKs to `rfqs`, `vendors`.
  - `active_rfq_line_item_claims`: PK `['requirement_line_item_id']`, FKs to `requirement_line_items`, `rfqs`.
  - `quotes`: PK `['id']`, unique `ix_quotes_quote_number`, FKs to `rfqs`, `vendors`.
  - `purchase_orders`: PK `['id']`, unique `ix_purchase_orders_po_number` and **`uq_purchase_orders_quote_id (['quote_id'], unique=True)`**, FKs to `users`, `organizations`, `projects`, `quotes`, `rfqs`, `vendors`.
  - `document_counters`: PK `['counter_key']`, columns `['counter_key', 'last_value', 'created_at', 'updated_at']`.
- **Downgrade `0007` $\rightarrow$ `0005` & Re-Upgrade `0005` $\rightarrow$ `0007` with Disposable Data:** **SUCCEEDED**
  - Seeded disposable rows (`REQ-20261203-042`, `RFQ-NGL-2026-0019`, `QTE-NGL-2026-0055`, `PO-NGL-2026-0017`, `rvi_mig_1`).
  - Downgraded cleanly to `0005_add_active_rfq_claims`: confirmed `document_counters`, `uq_purchase_orders_quote_id`, `first_opened_at`, and `first_responded_at` removed without data loss to underlying entities.
  - Re-upgraded to `0007_procurement_concurrency_guards`: confirmed `document_counters` seeded accurately (`PO-NGL-2026-: 17`, `QTE-NGL-2026-: 55`, `REQ-20261203-: 42`, `RFQ-NGL-2026-: 19`), `first_opened_at`/`first_responded_at` backfilled, and `uq_purchase_orders_quote_id` recreated cleanly.

---

## 3. Concurrent Test Methodology & Independent Connection Evidence (Phase 2)

Zero mocked SQL or SQLite was used for Phases 2–4:
1. **FastAPI Multi-Process Workers (`pg_phase2_fastapi_mp.py`):** Spawned independent OS worker processes (`multiprocessing.get_context("spawn")`) synced with `multiprocessing.Barrier`, bypassing in-process `_quote_submit_lock` / `_rfq_line_item_lock`. Each worker opened its own `psycopg2` connection and logged distinct server **`pg_backend_pid()`** values.
2. **Real Next.js `route.ts` + `neon.ts` via Local Neon-Protocol Adapter (`pg_neon_http_bridge.py` + `pg_phase2_nextjs_real_pg.cjs` + `pg_phase3_extra.cjs`):** Compiled unmodified `neon.ts`, `server-auth.ts`, `po-pdf.ts`, and `route.ts`, routing `fetch` calls to a local scratch HTTP `/sql` server backed by `psycopg2.pool.ThreadedConnectionPool(minconn=2, maxconn=20)` against `nanjilbuilds_test` (with real SQL `$1..$N` binding, `RealDictCursor`, `pg_backend_pid()` tracking, and PostgreSQL `pgcode`/`constraint`/`detail` error payloads).

---

## 4. Concurrency Scenario Results (Phase 2)

| Scenario | FastAPI (Multi-Process PG) | Next.js (`route.ts` + `neon.ts` PG Pool) | Outcome |
| :--- | :--- | :--- | :--- |
| **1. Two simultaneous RFQ creation attempts (same requirement/item)** | `statuses=[200, 400]`, distinct `pg_backend_pid`: `[125, 126]`; `rfqs=1`, `claims=1` | `statuses=[200, 400]`, `rfq=RFQ-NGL-2026-0001`, distinct `pg_pids=[147, 148]`; `rfqs=1`, `claims=1` | **PASS** |
| **2. Concurrent quote submissions (same RFQ & same vendor)** | `statuses=[200, 200]`, `QTE-NGL-2026-0001` & `-0002`, distinct `pg_pids=[128, 129]` | 3 parallel quotes (2 same vendor, 1 vendor 2): `[200, 200, 200]`, `QTE-NGL-2026-0001..0003`, `pg_pids=[147..151]` | **PASS** |
| **3. Two simultaneous award attempts for same RFQ (competing & same quote)** | Competing quotes race: `statuses=[200, 400]`, distinct `pg_pids=[132, 133]`; `purchase_orders=1`, `rfq.status='awarded'` | 3-way race (2 same quote + 1 competing quote): `statuses=[200, 400, 400]`, `PO-NGL-2026-0001`; plus `awardQuote` vs `closeRfq` race `[400, 200]` | **PASS** |
| **4. Concurrent document-number allocation & 9999 / 10000 / 10001 rollover** | 4 OS processes (`pg_pids=[135..138]`): `QTE-NGL-2098-9999..10002`, `PO-NGL-2098-9999..10002` | Counters seeded `9998` -> generated `RFQ-NGL-2026-9999/10000`, `QTE-NGL-2026-9999/10000/10001`, `PO-NGL-2026-9999/10000` cleanly | **PASS** |
| **5. Transaction failure during RFQ creation** | SAVEPOINT retry on `rfq_number` collision succeeded (`3` attempts); `before_flush` `23503` on claim rolled back with `rfqs=0`, `req.status='submitted'` | Invalid date (`22007`) inside `createRfq` CTE rolled back with `rfqs=0`, `claims=0`, `req.status='submitted'` | **PASS** |
| **6. Transaction failure during quote submission** | `before_flush` `23503` on `QuoteLineItem` rolled back (`quotes=0`, `inv.status='invited'`) & propagated `IntegrityError` | Bad FK (`rli_nonexistent_fk` -> `23503`) inside `ins_lines` rolled back `ins_quote`, `upd_inv`, and `document_counters` increment (`ctrBefore == ctrAfter`); post-commit `502` executed strictly once (`HTTP 503 uncertain_commit: true`, `quotes=1`) | **PASS** |
| **7. Transaction failure during award & PO creation** | `before_flush` `23503` on `PurchaseOrderItem` rolled back (`pos=0`, `quote.status='submitted'`, `rfq.status='open'`) | PL/pgSQL `BEFORE INSERT ON purchase_order_items` trigger raising `23514` mid-CTE rolled back `upd_rfq`, `upd_quote`, `upd_req`, `seq_next`, and `ins_po` (`pos=0`, `poCtrBefore == poCtrAfter`); post-commit `502` executed strictly once (`HTTP 503 uncertain_commit: true`, `purchase_orders=1`) | **PASS** |

---

## 5. PostgreSQL-Specific SQL Execution Results (Phase 3)

All target PostgreSQL syntax and behaviors executed cleanly on PostgreSQL 16.14:
- **`FOR UPDATE OF rli` (`createRfq`):** Executed cleanly across competing connections with `jsonb_to_recordset` and `locked_req` CTEs without syntax or lock-target errors.
- **`GREATEST`:** Executed in `seq_next` (`createRfq`, `submitQuote`, `awardQuote`) and FastAPI `_allocate_sequential_number` against `document_counters`, advancing monotonically above `9998 -> 9999 -> 10000 -> 10001`.
- **`jsonb_to_recordset`:** Executed multi-row inserts into `rfq_line_items`, `active_rfq_line_item_claims`, `rfq_vendor_invitations`, and `quote_line_items`, including `nullif(..., '')` handling on nullable `requirement_line_item_id`.
- **`ON CONFLICT`:** Verified both `ON CONFLICT (counter_key) DO UPDATE` (`document_counters`) and `ON CONFLICT (rfq_id, vendor_id) DO UPDATE` (`rfq_vendor_invitations` via `ix_rvi_rfq_vendor`, setting `first_opened_at` / `first_responded_at` via `coalesce`).
- **PostgreSQL Unique Violation (`23505`):** Direct duplicate PO insert for same `quote_id` raised real PostgreSQL error `code='23505'`, `constraint='uq_purchase_orders_quote_id'`.
- **Writable CTEs, `gen_random_uuid()`, & Rollback:** Verified single-statement atomicity across `createRfq`, `closeRfq`, `submitQuote`, and `awardQuote` (including PL/pgSQL trigger failure mid-CTE rolling back earlier CTE mutations cleanly) and PostgreSQL `READ COMMITTED` `EvalPlanQual` serialization across `awardQuote` vs `closeRfq` and competing `awardQuote` calls.

---

## 6. Data Integrity & Database Preservation Results (Phase 4)

- **Historical Compatibility:** Confirmed legacy quote (`QTE-NGL-2025-0001` without `rfq_vendor_invitations` record) remained readable in `/api/v1/procurement/quotes/compare/{rfq_id}` alongside newly submitted invited quotes (`quotes_count=2`).
- **Zero Orphaned / Partial Records:** Post-failure checks after all injected errors verified zero stray RFQs, claims, quotes, POs, or bumped `document_counters`.
- **Disposable Database Cleanup State:** Verified `nanjilbuilds_test` cleaned back to `0` rows across `organizations`, `users`, `vendors`, `requirements`, `rfqs`, `active_rfq_line_item_claims`, `rfq_vendor_invitations`, `quotes`, `purchase_orders`, and `document_counters`, with `alembic_version = [('0007_procurement_concurrency_guards',)]` (with test-only widened `version_num VARCHAR(64)`).
- **Existing SQLite Database (`nanjilbuilds.db`) Integrity:**
  - Baseline & Post-Task 10C SHA-256: **`ea6b25a7674bb11b4716cff44c262456784ba4331e978e3f67fe2681db115071`** (**100% unchanged**).
- **Production Neon & External Side Effects:** Zero connections made to Neon; zero emails, WhatsApp messages, webhooks, or external vendor invitations sent.

---

## 7. Failed, Skipped and Untested Scenarios

1. **FAILED — Unmodified Alembic `0001` $\rightarrow$ `0007` Migration on PostgreSQL:**
   - Fails at `0006_add_invitation_lifecycle_timestamps` (`40` chars) with `psycopg2.errors.StringDataRightTruncation: value too long for type character varying(32)` because `alembic_version.version_num` defaults to `VARCHAR(32)`. Revision `0007_procurement_concurrency_guards` (`35` chars) also exceeds `32` chars.
2. **Remaining / Minor Untested Items:**
   - **Real remote Neon HTTP gateway (`https://<neon-host>/sql`):** Tested using a faithful local HTTP-to-`psycopg2` bridge reproducing Neon's JSON envelope (`rows`, `code`, `constraint`, `detail`, `502` injection) rather than Neon's cloud proxy (intentionally avoided per non-production rules).
   - **Concurrent Next.js `ensureRfqForRequirement` / `createRequirement`:** Legacy multi-statement path (used only for newly created line items) was not tested concurrently on PostgreSQL; `createRfq` atomic CTE was verified instead.

---

## 8. Remaining Risks and Production-Readiness Assessment

- **Immediate Deployment Blocker (Must Fix Before Production Migration):**
  - Alembic cannot run `0006` or `0007` on PostgreSQL (`alembic_version.version_num VARCHAR(32)`) without either:
    1. Widening `alembic_version.version_num` (e.g., via `version_table_pk` / explicit `ALTER TABLE alembic_version ALTER COLUMN version_num TYPE VARCHAR(64)` before `0006` updates `alembic_version`, or in `env.py` `context.configure` / pre-migration step), **or**
    2. Shortening unapplied revision IDs (`0006_*`, `0007_*`) to $\le 32$ characters (keeping compatibility if no DB is stamped with the long names yet; note `nanjilbuilds.db` is still at `0005_add_active_rfq_claims` [26 chars]!).
- **Concurrency Readiness (Code-Level):** Once migrations can record their revision IDs cleanly, **both FastAPI and Next.js Task 10B-R concurrency protections, document numbering ($\ge 10{,}000$), `neon.ts` non-retry semantics, and PostgreSQL writable CTEs are verified working on live PostgreSQL 16.14**.

---

## 9. Final Verdict

**FAIL** *(Critical Migration Compatibility Failure on PostgreSQL)*

Every Phase 2 concurrency scenario, Phase 3 PostgreSQL SQL construct (`FOR UPDATE OF rli`, `GREATEST`, `jsonb_to_recordset`, `ON CONFLICT`, `23505`, `EvalPlanQual`, mid-CTE rollbacks, `502` write non-replay, `9999/10000/10001`), and Phase 4 data-integrity check **PASSED** against live PostgreSQL 16.14. However, Phase 1 **FAILED** when running unmodified `alembic upgrade head` against a fresh PostgreSQL database because `0006_add_invitation_lifecycle_timestamps` (40 chars) and `0007_procurement_concurrency_guards` (35 chars) overflow Alembic's `alembic_version.version_num VARCHAR(32)` column (`psycopg2.errors.StringDataRightTruncation`).
