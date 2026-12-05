# Task 10B-R2 — Final Read-Only Implementation Review

**Review Type:** Strict Read-Only Technical Audit  
**Scope:** Independent code, SQL, test, documentation, and safety review of Task 10B-R changes (`apps/web/src/lib/neon.ts`, `apps/web/src/app/api/v1/[...path]/route.ts`, `apps/api/src/modules/procurement.py`, tests, and Builder Integration Framework documentation).  
**Constraints Verified:** Zero files edited outside this review report; zero migrations run; zero Neon/production DB connections; `nanjilbuilds.db` untouched.

---

## 1. Finding-by-Finding Assessment

### Finding 1 — `apps/web/src/lib/neon.ts`: SQL Read/Write Classification, Write-Once Safety & Error Fidelity
- **Status:** **PASS (With Minor Regex-Parser Caveat)**
- **Exact File & Line References:**
  - `isReadOnlySql` & `stripSqlCommentsAndLiterals`: `apps/web/src/lib/neon.ts:79-109`
  - `SqlOptions` & `NeonSqlError`: `apps/web/src/lib/neon.ts:31-77`
  - `sql()` / `sqlOne()` retry & error-classification loop: `apps/web/src/lib/neon.ts:111-253`
  - Explicit `{ readOnly: false }` callers: `apps/web/src/app/api/v1/[...path]/route.ts:157` (`allocateSequential`), `:1675` (`createRfq`), `:1859` (`closeRfq`), `:2467` (`submitQuote`), `:2795` (`awardQuote`)
- **Verified Behavior Against All SQL Callers:**
  - Scanned all SQL call sites across `apps/web/src`: `route.ts` (160 calls), `auth/login` (1), `auth/otp/send` (2), `auth/otp/verify` (2), `auth/register` (3), `lib/google-oauth.ts` (3), and `lib/server-auth.ts` (1). Only 4 `WITH` queries exist (`createRfq`, `closeRfq`, `submitQuote`, `awardQuote`); all 4 contain `FOR UPDATE`, DML (`INSERT`/`UPDATE`/`DELETE`), and `RETURNING`, so `isReadOnlySql` returns `false`, AND all 4 pass `{ readOnly: false }` explicitly.
  - Because `sql()` checks `options.readOnly === false ? false : isReadOnlySql(query)` (`line 125`), even an erroneous `{ readOnly: true }` override cannot force retries on a DML/locking statement.
  - Writable operations enforce `maxAttempts = 1` (`line 127`). Definite PostgreSQL/4xx failures (`!isTransientHttp || Boolean(pgCode)` at `line 184`) throw `NeonSqlError` with `definiteFailure: true, commitOutcomeUncertain: false, retryable: false`, preserving `code`, `constraint`, `detail`, and `httpStatus` (`lines 160-209`). Crucially, `if (!error.retryable || attempt === maxAttempts - 1) throw error;` inside `catch` (`lines 213-217`) prevents the earlier Task 10B bug where `throw lastError` inside `try` fell into `catch` and kept retrying non-retryable errors.
  - Uncertain write failures (dropped socket, timeout, HTTP 5xx/429 without `pgCode`, invalid JSON on 200) throw `NeonSqlError` with `definiteFailure: false, commitOutcomeUncertain: true` in 1 attempt; `handle()` (`route.ts:3594-3604`) translates `commitOutcomeUncertain` to **HTTP `503`** (`uncertain_commit: true`).
- **Syntax Edge Cases Checked on `isReadOnlySql`:**
  - **Covered:** `--` line comments, `/* ... */` block comments, `$tag$...$tag$` dollar quotes, `'...'` string literals (including `''`), multi-statement `;` splitting, DML/DDL/lock keywords (`insert`, `update`, `delete`, `merge`, `returning`, `create`, `alter`, `drop`, `truncate`, `copy`, `call`, `do`, `grant`, `revoke`, `lock`, `for update|no key update|share|key share`), while avoiding false negatives on column names like `created_at`/`updated_at` (`\b` boundary).
  - **Known Regex Caveats (Not triggered by current codebase):** Nested PostgreSQL block comments (`/* a /* b */ ... */`), PostgreSQL `E'...\''` backslash escapes, and `SELECT side_effect_fn()` / `SELECT nextval(...)` calls are not parsed as a full PostgreSQL lexer would.

### Finding 2 — `apps/web/src/app/api/v1/[...path]/route.ts`: Atomic `createRfq`, `submitQuote`, `awardQuote`, `closeRfq` & Numbering ($\ge 10{,}000$)
- **Status:** **PASS (Pending Live PostgreSQL Staging Execution)**
- **Exact File & Line References:**
  - `createRfq` atomic CTE: `apps/web/src/app/api/v1/[...path]/route.ts:1461-1750`
  - `closeRfq` CTE: `apps/web/src/app/api/v1/[...path]/route.ts:1825-1888`
  - `submitQuote` CTE: `apps/web/src/app/api/v1/[...path]/route.ts:2270-2525`
  - `awardQuote` CTE: `apps/web/src/app/api/v1/[...path]/route.ts:2591-2825`
  - Non-truncating number formatting: `route.ts:1559-1562` (`createRfq`), `:2347-2350` (`submitQuote`), `:2644-2647` (`awardQuote`), `:158-159` (`allocateSequential`)
- **Verified Atomicity, Locking, Uniqueness & Concurrency:**
  - **`createRfq` (`lines 1597-1728`):** Acquires `locked_req FOR UPDATE` $\rightarrow$ `locked_items FOR UPDATE OF rli` (`ORDER BY rli.id`, using `WHERE ... IN` to avoid applying `FOR UPDATE` to `jsonb_to_recordset`) $\rightarrow$ checks `existing_claims` $\rightarrow$ gates `seq_next`, `ins_rfq`, `ins_rfq_items`, `ins_claims`, `ins_invitations` (joined against `vendors`), and `upd_req` on `eligible`. Even if two concurrent `createRfq` calls pass snapshot checks before commit, `ins_claims` hits `active_rfq_line_item_claims` PK (`23505`), rolling back the entire single-statement CTE atomically with zero orphan RFQs/line-items and returning HTTP `400` (`line 1694-1696`).
  - **`submitQuote` (`lines 2389-2506`):** Locks `locked_rfq` $\rightarrow$ `locked_req` $\rightarrow$ `locked_inv` (`FOR UPDATE`); gates `seq_next`, `ins_quote`, `ins_lines` (`jsonb_to_recordset`), `upd_inv` (`ON CONFLICT (rfq_id, vendor_id) DO UPDATE`), and `upd_req` on `eligible`.
  - **`awardQuote` (`lines 2695-2818`):** Locks `locked_rfq` $\rightarrow$ `locked_req` $\rightarrow$ `locked_quote` (`FOR UPDATE`); updates `rfqs`, `quotes`, `requirements`, allocates `PO-NGL-*` via `document_counters`, inserts `purchase_orders` and `purchase_order_items` (`gen_random_uuid()`). `uq_purchase_orders_quote_id` collision converts immediately to HTTP `400` (`line 2813`).
  - **`closeRfq` (`lines 1829-1875`):** Locks `target_rfq FOR UPDATE`, rejects `'awarded'`/`'cancelled'`, atomically sets `closed` and deletes `active_rfq_line_item_claims`.
  - **Numbering at 9999, 10000, 10001:** All 3 SQL CTEs use `case when length(s.last_value::text) >= 4 then s.last_value::text else lpad(s.last_value::text, 4, '0') end`, preserving `'0001'..'9999'` and expanding `'10000'`, `'10001'`, `'125000'` identically to FastAPI and `allocateSequential`.

### Finding 3 — `apps/api/src/modules/procurement.py`: Nested SAVEPOINTs, Lock Retention & Scoped `IntegrityError` Handling
- **Status:** **PASS**
- **Exact File & Line References:**
  - `_is_unique_violation` & `_max_suffix_for_prefix`: `apps/api/src/modules/procurement.py:131-165`
  - `create_requirement` savepoint loop: `apps/api/src/modules/procurement.py:378-408`
  - `create_rfq` lock + savepoint loop + commit scoping: `apps/api/src/modules/procurement.py:759-862`
  - `submit_quote` error scoping: `apps/api/src/modules/procurement.py:1585-1595`
  - `award_quote_and_create_po` error scoping: `apps/api/src/modules/procurement.py:1846-1858`
- **Verified Session State, Lock Preservation & Error Translation:**
  - Both `create_requirement` (`line 382`) and `create_rfq` (`line 795`) isolate document-number flush retries inside `with db.begin_nested():`. On `IntegrityError` for `rfq_number` / `requirement_code`, SQLAlchemy rolls back only the nested SAVEPOINT—preserving the outer PostgreSQL transaction and keeping `RequirementLineItem` `.with_for_update()` locks (`line 763`) and outer session objects intact.
  - Every `IntegrityError` handler checks the exact target constraint before translating:
    - `create_requirement`: `("requirement_code", "ix_requirements_requirement_code")`
    - `create_rfq` flush retry: `("rfq_number", "ix_rfqs_rfq_number")`
    - `create_rfq` commit (`line 853`): `("active_rfq_line_item_claims", "requirement_line_item_id")` $\rightarrow$ HTTP `400`; other `IntegrityError`s re-raise after `db.rollback()`.
    - `submit_quote`: `("quote_number", "ix_quotes_quote_number")` $\rightarrow$ retry, HTTP `409` only on retry exhaustion; unrelated `IntegrityError`s re-raise after `db.rollback()`.
    - `award_quote_and_create_po`: `("uq_purchase_orders_quote_id", "purchase_orders.quote_id", "(quote_id)")` $\rightarrow$ HTTP `400`; `("po_number", "ix_purchase_orders_po_number")` $\rightarrow$ retry / HTTP `409` on exhaustion; unrelated `IntegrityError`s re-raise.
  - `_is_unique_violation` (`line 133`) reads both `pgcode` and `sqlstate` (`"23505"`), plus SQLite/PG unique constraint message fallbacks. `_max_suffix_for_prefix` (`line 160`) checks `suffix.isascii() and suffix.isdigit()`.

---

## 2. Test Mapping & Coverage Classification

### A. Mapping Task 10B Review Findings $\rightarrow$ Task 10B-R Regression Tests

| Task 10B `FAIL` Finding | Task 10B-R Test Coverage & Exact Location |
| :--- | :--- |
| **`neon.ts` retries writable `WITH` CTEs (`submitQuote`, `awardQuote`, `closeRfq`)** | `concurrency-regression.test.cjs:927-1125`: 6 real `neon.ts` tests covering read retries (`1`), writable CTE/lock exclusion (`2`), constraint non-retry (`3`), `submitQuote` dropped connection -> 1 attempt + HTTP `503` (`4`), `awardQuote` HTTP `502` -> 1 attempt + HTTP `503` (`5`), timeout `commitOutcomeUncertain` + `uq_purchase_orders_quote_id` (`6`). |
| **PostgreSQL `lpad(..., 4, '0')` truncates numbers $\ge 10{,}000$** | `concurrency-regression.test.cjs:825-884` (asserts non-truncating SQL regex + `9999`, `10000`, `10001`, `125000` in `submitQuote`, `awardQuote`, `createRfq`); `test_procurement_concurrency.py:642-691` (`9999`, `10000`, `10001` & concurrent `125000..125003` via FastAPI). |
| **FastAPI `create_rfq` `db.rollback()` drops `FOR UPDATE` + over-broad `IntegrityError` 409/400** | `test_procurement_concurrency.py:550-639`: monkeypatches colliding `rfq_number` (`SAVEPOINT` succeeds on 3rd attempt) and injects unrelated `23503` FK `IntegrityError` during `submit_quote` & `award_quote_and_create_po` (proving `IntegrityError` propagates unmasked). |
| **Next.js `createRfq` multi-statement non-atomicity** | `concurrency-regression.test.cjs:886-923`: verifies mid-CTE failure leaves zero partial rows and competing concurrent `createRfq` calls produce strictly 1 RFQ (`200` + `400`). |

### B. Test Execution Type Classification

| Test File / Suite | Result (Latest Run) | Execution Fidelity Classification |
| :--- | :--- | :--- |
| `apps/web/tests/concurrency-regression.test.cjs` lines `926-1125` (6 tests) | 6/6 passed | **Real `neon.ts` JS execution against mocked `fetch()` HTTP responses** (no real Postgres wire/SQL execution). |
| `apps/web/tests/concurrency-regression.test.cjs` lines `547-924` (7 tests) | 7/7 passed | **Mocked in-memory SQL CTE simulations** (`withRfqRowLock` async mutex + synthetic JS arrays). |
| `apps/web/tests/security-regression.test.cjs` (5 tests) | 5/5 passed | **Mocked in-memory SQL security simulations** (verifies auth/token/RBAC/confidentiality paths). |
| `apps/api/tests/test_procurement_concurrency.py` (10 tests) + rest of `pytest` (31 tests) | 41/41 passed | **Isolated SQLite temp-DB runtime (`conftest.py`) + thread locks** (`_quote_submit_lock` / `_rfq_line_item_lock`) + **PostgreSQL DDL compile tests** (`test_postgres_compatibility.py`). |
| `test_migrations_isolated.py` | Exited 0 | **Isolated SQLite Alembic migration test** (`0001` $\rightarrow$ `0007` $\rightarrow$ `0005` $\rightarrow$ `0007`). |

### C. PostgreSQL Behaviors Remaining Untested Against a Live Engine
1. PostgreSQL `EvalPlanQual` (`EPQ`) re-evaluation across concurrent connections inside multi-CTE `submitQuote`, `awardQuote`, `closeRfq`, and `createRfq` statements under `READ COMMITTED`.
2. PostgreSQL execution of `locked_items ... FOR UPDATE OF rli` (`createRfq`), `jsonb_to_recordset`, `gen_random_uuid()`, and `ON CONFLICT (rfq_id, vendor_id)` (`submitQuote`).
3. Live PostgreSQL evaluation of `case when length(s.last_value::text) >= 4 then s.last_value::text else lpad(...) end` at counter boundary `9999 -> 10000`.
4. Real `psycopg2` `IntegrityError` (`pgcode = "23505"`, `constraint` names from PG `active_rfq_line_item_claims_pkey`, `ix_quotes_quote_number`, `ix_purchase_orders_po_number`, `uq_purchase_orders_quote_id`) and real Neon HTTP SQL API `/sql` JSON error/502 envelopes.
5. `alembic upgrade head` (`0006` + `0007`) against a live PostgreSQL staging database.

---

## 3. Integration Documentation & Compatibility Review

Inspected `docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md`, `docs/roadmap/BUILDER_INTEGRATION_ROADMAP.md`, and `TASK_10B_REMEDIATION_AND_INTEGRATION_PLANNING_REPORT.md`:

- **Zero Accidental Implementation Confirmed:** `git status --short` shows only `docs/architecture/` and `docs/roadmap/` added; zero routes, models, Alembic migrations, webhook workers, or Portal settings UI were created (`amal.py`, `integrations.py`, `portal/builder/page.tsx` remain untouched).
- **Schema & Security Alignment:**
  - Accurately reflects existing tables (`integration_credentials`, `amal_sync_logs`, `notification_logs`, `audit_logs`, `requirements`, `rfqs`, `rfq_vendor_invitations`, `quotes`, `vendors`) and explicitly calls out pre-existing issues (`IntegrationCredential.secret_key` plaintext storage, Next.js `amalIndent` column mismatch `payload` vs `request_payload` at `route.ts:3092`, and missing `brand`/`delivery_timeline` fields on quote tables).
  - Properly preserves Task 4/9 invitation-bound signed-token security, strict `org_id` tenant isolation, approver-only PO creation (no automatic award), no automated WhatsApp/SMS sending, and clearly separates confirmed rules from unconfirmed recommendations (`quote.received` push cadence, `409` vs `200` idempotent replay status, post-RFQ revisions, external PO handling).

---

## 4. Safety & Database Preservation Verification

- **`nanjilbuilds.db` SHA-256:** `ea6b25a7674bb11b4716cff44c262456784ba4331e978e3f67fe2681db115071` (verified identical via read-only mode `mode=ro`).
- **Local DB State:** `272` vendors, `alembic_version = [('0005_add_active_rfq_claims',)]` unchanged.
- **No Production / Neon Connections:** Confirmed `PG_ENV_PRESENT: []`; zero commits, pushes, deployments, or external messages triggered.

---

## 5. Remaining Risks

1. **Unverified Live PostgreSQL Runtime (Blocking for Production):** All multi-CTE PostgreSQL semantics (`FOR UPDATE OF rli`, `EPQ`, `GREATEST`, `jsonb_to_recordset`, live Neon `/sql` wire errors) have only been audited statically and tested against SQLite/mocks.
2. **Invalid Date Input on `createRfq` / `submitQuote`:** Passing malformed date strings to `nullif($6, '')::date` (`route.ts:1563`) or `nullif($9, '')::date` (`route.ts:2352`) produces SQL `22007` (HTTP `500`) instead of `400` validation errors.
3. **Missing DB-Level Single-Active-PO-Per-RFQ Index:** `uq_purchase_orders_quote_id` enforces 1 PO per `quote_id`, whereas 1 active PO per `rfq_id` currently relies on `locked_rfq FOR UPDATE` + `existing_pos` rather than a partial unique index `purchase_orders(rfq_id) WHERE lower(status) <> 'cancelled'`.
4. **Legacy Export & Adapter Minor Gaps:** `neon.ts:325-359` keeps legacy `nextSequential`/`nextSequential3` exported (unused by `route.ts`), `amal.py:258-267` still uses `db.rollback()` in its requirement-code retry loop, and `createRequirement` / `ensureRfqForRequirement` in Next.js (`route.ts:868-1039`) uses separate statements for newly created items.

---

## 6. PostgreSQL Staging Test Plan

Execute in order against a **disposable Neon branch or Docker PostgreSQL 15/16 staging DB** (never production):

1. **Schema Bootstrap & Migrations:** Initialize base schema (for empty DBs because `0001_initial_schema.py` is a `pass` stub), verify `SELECT quote_id FROM purchase_orders GROUP BY quote_id HAVING COUNT(*) > 1;` is empty, and run `alembic upgrade head` (`0006` + `0007`), checking `document_counters` backfill maxima and `ix_rvi_rfq_vendor` / `uq_purchase_orders_quote_id` indexes.
2. **Real PostgreSQL `pytest` Concurrency Execution:** Point `DATABASE_URL` at the disposable PostgreSQL staging DB and run multi-process workers (e.g., multiple Uvicorn workers or separate Python processes without relying on `_quote_submit_lock`) concurrently executing `create_rfq`, `submit_quote`, `award_quote_and_create_po`, and `close_rfq`, verifying zero duplicate POs, zero duplicate active RFQ claims, and intact `23505`/`23503` constraint propagation.
3. **Real Next.js Neon HTTP Execution:** Point `apps/web` at the Neon staging `/sql` endpoint and run real `createRfq` (competing claims), `submitQuote`, `awardQuote` (competing quotes + same quote + award-vs-close race), `closeRfq`, and counter seed `9999 -> 10000 -> 10001` via `POST /api/v1/procurement/...`.
4. **Fault-Injected Transport Test:** Inject an HTTP `502` / timeout after Neon commits `submitQuote` and `awardQuote` to verify single execution (`HTTP 503`, `uncertain_commit: true`, zero duplicate quotes/POs).
5. **Security Smoke Check:** Verify Task 9 RFQ/competitor confidentiality, signed token checks, and `POST /api/v1/.../invite-links` preservation on live PostgreSQL before clearing Phase 1.

---

## 7. Final Verdict

**CONDITIONAL PASS**

All code defects identified in `TASK_10B_READ_ONLY_REVIEW.md` have been cleanly remediated in FastAPI and Next.js, isolated test coverage and builds pass (`41` FastAPI tests, `18` Next.js tests including real `neon.ts` transport/classification checks, `tsc --noEmit`, `next build`, and `test_migrations_isolated.py`), `nanjilbuilds.db` is preserved intact, and the Builder Integration Framework documentation/roadmap accurately captures the specification without premature implementation. **Promotion to production and starting Phase 2 integration implementation remain strictly conditioned on executing and passing the Section 6 PostgreSQL staging verification plan against a live PostgreSQL / Neon staging database.**
