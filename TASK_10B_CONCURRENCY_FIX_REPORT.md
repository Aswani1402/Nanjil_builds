# Task 10B — Procurement Concurrency & Data-Integrity Fix Report

**Project:** NanjilBuilds.in  
**Date:** 2026-12-02  
**Scope:** Procurement reliability & concurrency hardening across FastAPI and Next.js (`/api/v1/[...path]`) — no connected catalogue, services, or vendor import changes performed.

---

## 1. Initial Git Status & HEAD Baseline

- **Branch:** `main`
- **HEAD Commit:** `c4f24ecc305a9466754b49a444cb5002e015059c`
- **Initial Uncommitted Changes Preserved (`git status --short`):**
  - Security/Test hardening (Tasks 4/6/9): `TESTING.md`, `apps/api/src/core/config.py`, `apps/api/src/core/security.py`, `apps/api/src/modules/procurement.py`, `apps/api/tests/conftest.py`, `apps/api/tests/test_financial_and_tax.py`, `apps/api/tests/test_procurement_workflow.py`, `apps/api/tests/test_signed_vendor_security.py`, `apps/web/package.json`, `apps/web/src/app/api/v1/[...path]/route.ts`, `apps/web/src/app/quote/[id]/page.tsx`, `apps/web/src/components/procurement/VendorInviteLinksPanel.tsx`, `apps/web/src/lib/server-auth.ts`, `apps/web/tests/`, `packages/db/models/procurement.py`, `packages/db/alembic/versions/0006_add_invitation_lifecycle_timestamps.py`, `test_migrations_isolated.py`.
  - Pre-existing vendor seed changes: `packages/seed/data/vendors.json`, `packages/seed/seed_db.py`, `packages/seed/data/combined_vendor_master_list.csv`, `packages/seed/import_combined_vendors.py`.

---

## 2. Root Cause Analysis of Concurrency & Data-Integrity Risks

1. **Duplicate Awards & Competing Purchase Orders (`award_quote_and_create_po` & `awardQuote`)**
   - *FastAPI:* `award_quote_and_create_po` relied only on an in-process `threading.Lock` (`_quote_submit_lock`), acquired no PostgreSQL row locks (`with_for_update()`), did **not** verify `rfq.status` (`open`) or `requirement.status`, and issued unguarded `PurchaseOrder` inserts before updating `quote.status` and `rfq.status`. Concurrent multi-worker awards (on the same quote or competing quotes) or awarding after `close_rfq` could create multiple competing Purchase Orders.
   - *Next.js:* `awardQuote` performed unguarded separate HTTP `SELECT` queries (`quotes`, `rfqs`, `requirements`), inserted into `purchase_orders`, looped HTTP `INSERT`s into `purchase_order_items`, and then issued three separate `UPDATE` HTTP requests (`quotes`, `rfqs`, `requirements`). Under Neon HTTP stateless requests, failures mid-sequence left partial POs or inconsistent states, and concurrent requests raced.
   - *Database Constraint:* No unique index existed on `purchase_orders(quote_id)` to block double-awarding the same quote at the storage engine layer. (A unique constraint on `purchase_orders(rfq_id)` was intentionally omitted to avoid blocking future PRD split-line awards across multiple quotes; single-award-per-RFQ is enforced via atomic conditional transitions `lower(rfqs.status) IN (...) -> 'awarded'` and non-cancelled PO existence checks.)

2. **RFQ Closing vs Quote Submission & Award Races (`close_rfq`, `submit_quote`, `submitQuote`)**
   - *FastAPI:* `close_rfq` did not use `.with_for_update()` on `RFQ` or `Requirement`, and did not check if the RFQ was already `'awarded'` before overwriting `rfq.status = "closed"` and deleting `ActiveRFQLineItemClaim` rows.
   - *Next.js:* `POST /api/v1/procurement/rfqs/{id}/close` was absent from the Next.js route dispatcher altogether.

3. **Non-Atomic Quote Line Items, Invitation & Requirement Updates in Next.js (`submitQuote`)**
   - Next.js `submitQuote` previously inserted `quotes` in HTTP call #1, looped `quote_line_items` in separate HTTP calls, called `recordInvitationQuoted` separately, and updated `requirements` separately. Any mid-flight HTTP/DB failure left an incomplete quote header with missing line items and stale invitation status.
   - FastAPI `submit_quote` also lacked explicit rollback + bounded retry handling around `IntegrityError` on `quote_number`.

4. **Concurrent Quote & PO Number Collisions (`COUNT(*) + 1`)**
   - Both FastAPI (`db.query(Quote).count() + 1`, `db.query(PurchaseOrder).count() + 1`) and Next.js (`select count(*)::int from quotes`, `select count(*)::int from purchase_orders`) could collide across concurrent workers/runtimes or with gaps / non-contiguous historical sequences.

5. **Inconsistent Locking Order**
   - Award read `Quote` before `RFQ`, whereas quote submission locked `RFQ` then `Requirement` and `close_rfq` did not lock rows in PostgreSQL.

---

## 3. Files Added and Modified (Task 10B)

- **Modified:**
  - `packages/db/models/commercial.py` — Added `DocumentCounter` model (`document_counters`) and `uq_purchase_orders_quote_id` unique index on `PurchaseOrder.quote_id`.
  - `packages/db/models/__init__.py` — Exported `DocumentCounter`.
  - `packages/db/session.py` — Added `timeout=15` and SQLite `PRAGMA busy_timeout = 15000` (PostgreSQL settings unchanged).
  - `apps/api/src/modules/procurement.py` — Canonical lock helpers, shared `document_counters`-backed reference allocators, bounded `IntegrityError` retry loops, atomic transactional rollbacks, and hardened `close_rfq`, `submit_quote`, `award_quote_and_create_po`.
  - `apps/web/src/lib/neon.ts` — Propagated PostgreSQL `code`/`constraint`/`detail` on HTTP `/sql` errors, added pure `isUniqueViolation` helper and digit-safe suffix max parsing in fallback sequence helpers.
  - `apps/web/src/app/api/v1/[...path]/route.ts` — Implemented single-statement atomic PostgreSQL writable CTEs for `submitQuote`, `awardQuote`, and new `closeRfq` (`POST /api/v1/procurement/rfqs/{id}/close`); added `document_counters` detection + fallback + bounded `23505` retry.
  - `apps/api/tests/conftest.py` — Applied `document_counters` and `uq_purchase_orders_quote_id` onto the isolated temporary test DB copy only.
  - `apps/web/tests/security-regression.test.cjs` — Updated mock SQL matcher to emulate new atomic writable CTEs cleanly while preserving all Task 4/6/9 security assertions.
  - `apps/web/package.json` — Added `tests/concurrency-regression.test.cjs` to `npm test`.
- **Added:**
  - `packages/db/alembic/versions/0007_procurement_concurrency_guards.py` — Additive Alembic migration creating `document_counters` (backfilled from existing `MAX` suffixes) and `uq_purchase_orders_quote_id` (plus clean `downgrade`).
  - `apps/api/tests/test_procurement_concurrency.py` — FastAPI concurrency, atomicity, locking, rollback, and numbering test suite (8 tests).
  - `apps/web/tests/concurrency-regression.test.cjs` — Next.js concurrency, atomicity, fallback, and numbering test suite (5 tests).
  - `TASK_10B_CONCURRENCY_FIX_REPORT.md` — This deliverable.

---

## 4. FastAPI Implementation Details (`apps/api/src/modules/procurement.py`)

- **Canonical Lock Helpers:** `_lock_rfq`, `_lock_requirement`, `_lock_quote`, and `_lock_invitation` acquire PostgreSQL `SELECT ... FOR UPDATE` row locks while retaining `_quote_submit_lock` for SQLite/same-process thread safety.
- **`close_rfq`:** Locks `RFQ -> Requirement`, verifies ownership, rejects closing `'awarded'` (`400`) or `'cancelled'` (`400`) RFQs, executes conditional status update (`WHERE lower(status) NOT IN ('awarded', 'cancelled')`), releases `ActiveRFQLineItemClaim`, and commits before logging `RFQ_CLOSED`.
- **`submit_quote`:** Validates auth/signed invite token and integer paise calculations prior to locking, then in a bounded retry loop (`max_attempts = 5`): locks `RFQ -> Requirement -> RFQVendorInvitation`, re-verifies invitation & RFQ/requirement eligibility & deadline, allocates `QTE-NGL-{YYYY}-{NNNN}`, inserts `Quote` and `QuoteLineItem` rows (`flush`), updates invitation lifecycle (`quoted`, `first_opened_at`, `first_responded_at`) and requirement status (`quoted`), and commits. Any failure rolls back the entire transaction; only unique violations specifically matching `quote_number` / `ix_quotes_quote_number` trigger a retry.
- **`award_quote_and_create_po`:** Performs non-locking `Quote.rfq_id` pre-lookup, then in a bounded retry loop (`max_attempts = 5`): locks `RFQ -> Requirement -> Quote`, validates open RFQ status, non-awarded quote/requirement status, and zero existing active POs for the quote or RFQ, executes conditional `.update()` checks across `rfqs`, `quotes`, and `requirements` requiring `rowcount == 1`, allocates `PO-NGL-{YYYY}-{NNNN}`, inserts `PurchaseOrder` and `PurchaseOrderItem`s, and commits before logging audit events. Unique violations on `uq_purchase_orders_quote_id` abort immediately with HTTP `400`; only `po_number` unique violations retry up to bound; all other DB errors roll back cleanly and raise.

---

## 5. Next.js / Neon HTTP Implementation Details (`neon.ts` & `route.ts`)

Because `apps/web` communicates with Neon over stateless HTTP `POST https://<host>/sql` (single SQL statement per HTTP call), multi-statement client-held `BEGIN ... COMMIT` blocks cannot span separate HTTP requests safely. Therefore, each write workflow was consolidated into **one single-statement PostgreSQL writable CTE** (`WITH ...`) executed atomically server-side per HTTP request:

- **`closeRfq` (`POST /api/v1/procurement/rfqs/{id}/close`):** Single writable CTE locks `rfqs` (`FOR UPDATE`), checks org ownership, conditionally updates `rfqs.status = 'closed'` if not `'awarded'`/`'cancelled'`, and deletes `active_rfq_line_item_claims`.
- **`submitQuote`:** Single writable CTE acquires `FOR UPDATE` locks on `rfqs -> requirements -> rfq_vendor_invitations`, validates open RFQ/requirement status, `submission_deadline >= current_date`, and non-declined invitation in `eligible`, atomically allocates `quote_number` (`document_counters` upsert only when `eligible` matches), inserts `quotes`, bulk-inserts all `quote_line_items` via `jsonb_to_recordset(...)`, upserts `rfq_vendor_invitations` (`quoted` + lifecycle timestamps with `0006` fallback), and conditionally updates `requirements.status = 'quoted'`. Any error inside the CTE rolls back the entire statement in PostgreSQL. Retries (bounded `5`) trigger only on Postgres `23505` matching `quote_number`/`ix_quotes_quote_number` (or unmigrated `document_counters` cache reset).
- **`awardQuote`:** Single writable CTE locks `rfqs -> requirements -> quotes` (`FOR UPDATE`), checks ownership and active PO absence, atomically updates `rfqs`, `quotes`, and `requirements` to `'awarded'`, bumps `PO-NGL-{YYYY}-` in `document_counters`, inserts `purchase_orders`, and inserts all `purchase_order_items` from `quote_line_items` using `gen_random_uuid()`. Any error rolls back the entire award cleanly. Retries trigger only on `23505` for `po_number`/`ix_purchase_orders_po_number`; `uq_purchase_orders_quote_id` (`23505`) immediately returns `400`.
- **Audit Events:** Written only *after* the atomic CTE or SQLAlchemy commit succeeds so audit inserts never extend row locks.

---

## 6. Quote & PO Number Generation Strategy

- **Preserved Format:** `QTE-NGL-{YYYY}-{NNNN}` and `PO-NGL-{YYYY}-{NNNN}` (plus `RFQ-NGL-{YYYY}-{NNNN}` and `REQ-{YYYYMMDD}-{NNN}`).
- **Shared Cross-Runtime Mechanism:** Both FastAPI and Next.js allocate numbers via row-locked atomic upsert on `document_counters` (`counter_key` PK):
  - On PostgreSQL: `INSERT INTO document_counters ... ON CONFLICT (counter_key) DO UPDATE SET last_value = GREATEST(document_counters.last_value, <max_existing_floor>) + 1, updated_at = ... RETURNING last_value`.
  - On SQLite (FastAPI local/test DBs): `MAX(...)` equivalent upsert on the exact same `document_counters` schema.
- **Unmigrated Schema Fallback:** If `document_counters` is absent (pre-`0007` DB), both runtimes compute the digit-safe `MAX` suffix for the prefix and allocate `max + 1` guarded by bounded unique-constraint retry (`5` attempts), never swallowing unrelated database errors. No Python `hash()` is used.

---

## 7. Transaction Boundaries & Global Lock Ordering

All state-mutating procurement operations acquire locks in strict canonical order:

1. `rfqs` (`RFQ`)
2. `requirements` (`Requirement`)
3. `quotes` (`Quote`)
4. `rfq_vendor_invitations` (`RFQVendorInvitation`)
5. `purchase_orders` / `active_rfq_line_item_claims` / `document_counters`

- No external API calls, notifications, or audit log writes occur while row locks are held.
- Validation and pure math happen before acquiring locks; mutations and commits happen inside a single transaction (FastAPI) or single writable CTE (Next.js).

---

## 8. New Regression Tests Added

### FastAPI (`apps/api/tests/test_procurement_concurrency.py`)
1. `test_concurrent_quote_submissions_and_revisions_preserve_unique_numbers`
2. `test_quote_number_unique_constraint_retry_and_floor_recovery`
3. `test_quote_submission_races_and_after_close_or_deadline`
4. `test_quote_submission_rollback_on_line_item_or_invitation_failure`
5. `test_concurrent_duplicate_award_same_and_different_quotes_and_post_award_quote`
6. `test_award_vs_close_race_and_award_after_close`
7. `test_award_rollback_on_po_and_po_item_and_status_failures`
8. `test_po_number_concurrent_generation_and_historical_preservation`

### Next.js (`apps/web/tests/concurrency-regression.test.cjs`)
1. Concurrent quote submissions from multiple vendors with monotonic numbers beyond historical `QTE-NGL-2026-0032` and quote comparison preservation (including historical uninvited quote).
2. Bounded `quote_number` unique constraint (`23505`) retry & non-unique DB error propagation with zero orphaned quote/line items.
3. Mid-flight `submitQuote` vs `closeRfq` interleaving blocked cleanly inside locked CTE check.
4. Concurrent dual award on same quote + competing quotes on same RFQ (`Promise.all`), closing awarded RFQ rejection, and `awardQuote` vs `closeRfq` race.
5. `uq_purchase_orders_quote_id` non-retry enforcement, atomic CTE rollback on failure during award, `po_number` (`23505`) retry, and pre-`0007` unmigrated fallback (`documentCountersPresent: false`).

---

## 9. Verification Results

| Gate | Command | Scope & Mode | Result |
|---|---|---|---|
| **Backend Pytest** | `python -m pytest apps/api/tests -v --tb=short` | Isolated temp SQLite copy of `nanjilbuilds.db` via `conftest.py` (run with `BypassSandbox: true` for Windows `TestClient` loopback `socketpair`) | **39 passed, 0 failed** (`21.77s`, 250 existing DeprecationWarnings) |
| **Isolated Migrations** | `python test_migrations_isolated.py` | Fresh temporary SQLite DB (`0001 -> 0007 -> downgrade 0005 -> upgrade 0007`) | **Passed cleanly** |
| **Next.js Tests** | `npm test` | Compiled TS handlers (`route.ts`, `neon.ts`, `server-auth.ts`, `po-pdf.ts`) against mock Postgres CTE/constraint state | **10 passed, 0 failed** (`5` security + `5` concurrency) |
| **TypeScript Check** | `npx tsc --noEmit` | Full `apps/web` TS check | **Passed (0 errors)** |
| **Next.js Prod Build** | `npm run build` | Sandbox attempts hit transient Windows `EPERM: operation not permitted, mkdir` on `.next\...`; succeeded cleanly with `BypassSandbox: true` | **Passed** (`Compiled successfully in 2.6s`, `20/20` static pages generated) |

*(Note: No separate Vitest/Jest runner exists; `apps/web` uses Node's built-in `node --test` runner via `npm test`.)*

---

## 10. PostgreSQL-Specific Behavior Still Requiring Live Staging Verification

SQLite (`conftest.py` / `test_migrations_isolated.py`) and the Next.js Node mock **do not prove real PostgreSQL wire/MVCC execution**. Before production rollout, a disposable **PostgreSQL staging database / Neon branch** (never production Neon) must verify:

1. **Multi-worker `SELECT ... FOR UPDATE` serialization & `EvalPlanQual` re-evaluation** under actual PostgreSQL `READ COMMITTED` across concurrent FastAPI worker processes + Next.js HTTP `/sql` CTEs.
2. **Next.js Neon HTTP writable CTE SQL compatibility on live PostgreSQL**, specifically:
   - `jsonb_to_recordset($12::jsonb)` column typing and casting in `submitQuote`.
   - `gen_random_uuid()` and `lpad(s.last_value::text, 4, '0')` in `awardQuote` & `submitQuote`.
   - `substring(... from (length($14) + 1)) ~ '^[0-9]+$'` regex suffix floor calculation against PostgreSQL strings.
   - Neon `/sql` HTTP error payload fields (`code: "23505"`, `constraint`) returned cleanly by PostgreSQL HTTP proxy when simulating unique-constraint collisions.
3. **Alembic `0006` + `0007` execution on PostgreSQL:** Verify clean `upgrade` and `downgrade` of `document_counters` and `uq_purchase_orders_quote_id` on Postgres schema, and verify no pre-existing duplicate `purchase_orders.quote_id` rows exist on staging prior to adding `uq_purchase_orders_quote_id`.

---

## 11. Local Database Preservation Verification

Checked read-only (`file:nanjilbuilds.db?mode=ro` and `Get-FileHash`) before and after all edits and test runs:

- **Before SHA-256:** `EA6B25A7674BB11B4716CFF44C262456784BA4331E978E3F67FE2681DB115071`
- **After SHA-256:** `EA6B25A7674BB11B4716CFF44C262456784BA4331E978E3F67FE2681DB115071`
- **Record Counts (Before & After):** `vendors=272`, `rfqs=24`, `rfq_vendor_invitations=76`, `quotes=32`, `purchase_orders=11` (unchanged).
- Production Neon was **not** touched or migrated.

---

## 12. Remaining Production Risks

1. **Multi-Statement Neon Batch vs Single-CTE Limit:** Because `apps/web/src/lib/neon.ts` uses Neon's stateless HTTP `/sql` endpoint, operations requiring application logic mid-transaction (`createRequirement` + `ensureRfqForRequirement` + `RequirementLineItem` + `RFQLineItem`) remain multi-request HTTP calls outside a single SQL CTE; `submitQuote`, `awardQuote`, and `closeRfq` now run as single-statement atomic CTEs, while `createRfq` / `createRequirement` retain `active_rfq_line_item_claims` PK guards and retry loops.
2. **Pre-existing Legacy Multiple-PO / Split-Award Future Changes:** While `uq_purchase_orders_quote_id` safely prevents double-awarding a quote, `award` transitions `rfqs.status = 'awarded'` (single PO per RFQ). Introducing line-level split awards in a future phase will require updating `_get_rfq_award_rejection_reason`, conditional RFQ updates, and the `rfq_po_count = 0` check intentionally at that time.
3. **Neon HTTP `data.code` Surfacing:** Neon's `/sql` JSON error format typically includes `code` (`"23505"`) and `constraint`, so fallback matching also checks error message substrings (`"unique constraint"`, `"ix_quotes_quote_number"`, `"ix_purchase_orders_po_number"`, `"uq_purchase_orders_quote_id"`); verifying live Neon error JSON on staging is recommended.

---

## 13. Exact Next Recommended Task

**Run Live PostgreSQL Staging Verification (Task 10C / Staging Migration & Concurrency Check)** against a **disposable PostgreSQL staging database or isolated Neon branch** (with Task 10B applied):
1. Apply Alembic `0006` and `0007` on the disposable Postgres instance (`alembic upgrade head`).
2. Execute live Postgres tests verifying Next.js single-statement writable CTEs (`submitQuote`, `closeRfq`, `awardQuote`), `FOR UPDATE` contention across concurrent FastAPI workers + Next.js requests, `document_counters` contention, and `23505` error handling.
3. Only after live PostgreSQL concurrency verification passes, proceed with user-approved Connected Materials/Services/Vendors phases.
