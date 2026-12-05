# Task 10B-R — Concurrency Remediation and Builder Integration Framework Planning Report

---

## 1. Initial Git State

Captured before making any Task 10B-R edits:

- **Branch:** `main`
- **HEAD Commit:** `c4f24ecc305a9466754b49a444cb5002e015059c`
- **Modified / Untracked Files Preserved:** Pre-existing working-tree work across vendor seed scripts, Task 4/6/9 security hardening, Task 10B concurrency changes, `TASK_10B_CONCURRENCY_FIX_REPORT.md`, and `TASK_10B_READ_ONLY_REVIEW.md` was preserved untouched except for targeted Task 10B-R fixes and new documentation deliverables (`docs/architecture/`, `docs/roadmap/`). No `reset`, `clean`, `stash`, `commit`, or `push` was executed.

---

## 2. Task 10B Defects Fixed

All critical and structural code defects flagged in `TASK_10B_READ_ONLY_REVIEW.md` were independently assessed and remediated:

1. **Neon HTTP Read/Write Classification & Blind Write Retries (`apps/web/src/lib/neon.ts`):**
   - Replaced `/^\s*(select|with)\b/i` with `isReadOnlySql(query)`, which strips SQL comments (`--`, `/* ... */`) and literals (`'...'`, `$$...$$`), rejects multi-statement queries, and disqualifies any query containing DML/DDL (`INSERT`, `UPDATE`, `DELETE`, `MERGE`, `CREATE`, `ALTER`, `DROP`, `TRUNCATE`, `COPY`, `CALL`, `DO`, `GRANT`, `REVOKE`, `LOCK`), `RETURNING`, or locking clauses (`FOR UPDATE` / `FOR SHARE` / `FOR NO KEY UPDATE` / `FOR KEY SHARE`).
   - Added explicit `{ readOnly?: boolean }` support in `SqlOptions` and passed `{ readOnly: false }` on `allocateSequential`, `createRfq`, `closeRfq`, `submitQuote`, and `awardQuote`.
   - Fixed the retry loop so definite SQL/client errors (`definiteFailure: true`, e.g., `23505` constraint violations, HTTP 4xx, or any Neon JSON error `code`) fail fast in 1 attempt—never swallowed into the `catch` retry path even on reads.
   - Introduced `NeonSqlError` preserving PostgreSQL `code`, `constraint`, `detail`, `httpStatus`, `failureKind` (`constraint | database | transport | timeout | http_transient | invalid_response`), `definiteFailure`, and `commitOutcomeUncertain`.
   - When a write (or writable CTE) encounters a dropped connection, timeout, or transient HTTP `5xx`/`429`, `sql()` executes strictly once (`maxAttempts = 1`) and throws `NeonSqlError` with `commitOutcomeUncertain: true, definiteFailure: false`. Next.js `handle()` maps `commitOutcomeUncertain` to **HTTP `503`** (`uncertain_commit: true`) so clients refresh state instead of blinding replaying writes.

2. **PostgreSQL `lpad(..., 4, '0')` Truncation Above 9,999 (`apps/web/src/app/api/v1/[...path]/route.ts`, `apps/api/src/modules/procurement.py`):**
   - Replaced `$prefix || lpad(s.last_value::text, 4, '0')` in Next.js `submitQuote`, `awardQuote`, and `createRfq` CTEs with `$prefix || case when length(s.last_value::text) >= 4 then s.last_value::text else lpad(s.last_value::text, 4, '0') end`.
   - Verified parity across FastAPI (`f"{int(next_val):0{width}d}"`), Next.js `allocateSequential` (`.padStart(width, "0")`), and Next.js SQL CTEs: values `1..9999` remain 4-digit zero-padded (`0001..9999`), while `10000`, `10001`, `125000`, etc. preserve full width without truncation or `COUNT(*) + 1`.
   - Hardened FastAPI `_max_suffix_for_prefix` with `suffix.isascii() and suffix.isdigit()` so non-ASCII Unicode digits cannot raise `ValueError`.

3. **FastAPI `create_rfq` Transaction Rollback & Scoped `IntegrityError` Handling (`apps/api/src/modules/procurement.py`):**
   - Replaced full `db.rollback()` inside the `create_rfq` and `create_requirement` document-numbering retry loops with SQLAlchemy SAVEPOINTs (`with db.begin_nested():`), ensuring `RequirementLineItem.with_for_update()` locks and the outer transaction remain intact across retries.
   - Scoped numbering retries strictly to `_is_unique_violation` on `rfq_number` / `requirement_code` / `quote_number` / `po_number`, and `create_rfq` final commit conflict detection strictly to `active_rfq_line_item_claims` / `requirement_line_item_id`. Unrelated `IntegrityError` failures (e.g., FK `23503`, `NOT NULL`) now roll back and propagate as real errors instead of misleading HTTP `409` concurrency or HTTP `400` active-claim messages.
   - Extended `_is_unique_violation` to also read `sqlstate == "23505"` alongside `pgcode == "23505"`.
   - Scoped Next.js `ensureRfqForRequirement` and `createRequirement` retry `catch` blocks to `rfq_number` / `requirement_code` unique violations.

4. **Next.js `createRfq` Multi-Request Partial Creation Defect (`apps/web/src/app/api/v1/[...path]/route.ts`):**
   - Replaced separate sequential HTTP `insert into rfqs` $\rightarrow$ `rfq_line_items` $\rightarrow$ `active_rfq_line_item_claims` $\rightarrow$ `rfq_vendor_invitations` $\rightarrow$ `update requirements` queries with a single atomic PostgreSQL writable CTE (`executeAtomicCreateRfq`: `locked_req` $\rightarrow$ `locked_items FOR UPDATE OF rli` $\rightarrow$ `existing_claims` $\rightarrow$ `eligible` $\rightarrow$ `seq_next` $\rightarrow$ `ins_rfq` $\rightarrow$ `ins_rfq_items` $\rightarrow$ `ins_claims` $\rightarrow$ `ins_invitations` $\rightarrow$ `upd_req`).
   - Any conflict on `active_rfq_line_item_claims` or database constraint failure rolls back the entire CTE atomically with zero orphaned RFQs, line items, invitations, or stale `requirements.status`.

---

## 3. Files Changed

| File | Role in Task 10B-R |
| :--- | :--- |
| [apps/web/src/lib/neon.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/lib/neon.ts) | `isReadOnlySql`, explicit `SqlOptions.readOnly`, `NeonSqlError` classification (`definiteFailure` vs `commitOutcomeUncertain`), write-once HTTP/transport guard |
| [apps/web/src/app/api/v1/[...path]/route.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts) | Atomic `createRfq` CTE, non-truncating 4-digit padding (`>= 10,000`) in `submitQuote`/`awardQuote`/`createRfq`, `{ readOnly: false }` on write CTEs, HTTP `503` on `commitOutcomeUncertain`, scoped retries in `ensureRfqForRequirement`/`createRequirement` |
| [apps/api/src/modules/procurement.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/procurement.py) | SAVEPOINT (`db.begin_nested()`) in `create_rfq` and `create_requirement`, scoped `IntegrityError` handling in `create_rfq`/`submit_quote`/`award_quote_and_create_po`, ASCII-digit guard in `_max_suffix_for_prefix` |
| [apps/web/tests/concurrency-regression.test.cjs](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/tests/concurrency-regression.test.cjs) | Added 6 `real neon.ts` tests, `9999/10000/10001/125000` formatting tests, and atomic `createRfq` concurrency/rollback tests |
| [apps/api/tests/test_procurement_concurrency.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/tests/test_procurement_concurrency.py) | Added SAVEPOINT retry + non-masked `IntegrityError` test (`test_create_rfq_savepoint_retry_preserves_transaction_and_unrelated_errors_not_masked`) and concurrent high-sequence test (`9999/10000/10001/125000+`) |
| [docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md) | Canonical proposed Builder Integration Framework specification (Sections A–J + Schema Compatibility Audit) |
| [docs/roadmap/BUILDER_INTEGRATION_ROADMAP.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/docs/roadmap/BUILDER_INTEGRATION_ROADMAP.md) | 11-phase proposed delivery roadmap with dependencies, security checks, tests, and completion criteria |
| [TASK_10B_REMEDIATION_AND_INTEGRATION_PLANNING_REPORT.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/TASK_10B_REMEDIATION_AND_INTEGRATION_PLANNING_REPORT.md) | This deliverable report |

---

## 4. Tests Run and Exact Results

All verification commands below were executed **after the final code edits**:

1. **FastAPI Backend Suite (`pytest apps/api/tests -v --tb=short` — Isolated SQLite Temp Copy via `conftest.py`):**
   - **Result:** **41 passed, 0 failed** in 28.44s (`test_postgres_compatibility.py` PG DDL checks + `test_amal_and_notifications.py` + `test_auth_and_security.py` + `test_builder_portal.py` + `test_financial_and_tax.py` + `test_health_and_catalogue.py` + `test_procurement_concurrency.py` [10 tests] + `test_procurement_workflow.py` + `test_signed_vendor_security.py` [5 tests] + `test_vendor_lifecycle_and_privacy.py`).
   - **Evidence Classification:** **SQLite-only isolated runtime tests + PostgreSQL dialect DDL compilation checks** (FastAPI executed out-of-sandbox due to Windows `anyio` loopback `socketpair()` sandbox block on `TestClient`).

2. **Next.js Security, Concurrency & Real `neon.ts` HTTP Retry Tests (`npm test`):**
   - **Command:** `node --test tests/security-regression.test.cjs tests/concurrency-regression.test.cjs`
   - **Result:** **18 passed, 0 failed** across 3 suites in 4.20s:
     - *Next.js procurement concurrency, atomicity & numbering suite*: **7 passed** (including `9999/10000/10001/125000` padding and atomic `createRfq` CTE rollback/concurrency).
     - *Neon HTTP read/write classification, transport retries & error fidelity (real `neon.ts`)*: **6 passed** (read retries, writable CTE exclusion, constraint error non-retry + metadata preservation, `submitQuote` dropped connection -> 1 attempt + HTTP `503`, `awardQuote` HTTP `502` -> 1 attempt + HTTP `503`, timeout `commitOutcomeUncertain` + `uq_purchase_orders_quote_id` deterministic rejection).
     - *Next.js signing secrets & security regression suite*: **5 passed**.
   - **Evidence Classification:** **Real `neon.ts` fetch-mocked HTTP behavior + mocked SQL in-memory CTE simulations** (no live PostgreSQL wire execution).

3. **Next.js TypeScript & Production Build:**
   - `node node_modules/typescript/bin/tsc --noEmit` (sandboxed): **Exit code 0** (0 errors).
   - `npm --prefix NanjilBuilds/apps/web run build` (executed unsandboxed after sandbox OneDrive `EPERM: mkdir` block): **Exit code 0**, `Compiled successfully in 3.1s`, typechecking/linting passed, 20/20 static pages generated.

4. **Alembic Migration Verification (`python test_migrations_isolated.py`, sandboxed):**
   - **Result:** **Exit code 0** — clean SQLite upgrade `0001` $\rightarrow$ `0007_procurement_concurrency_guards`, downgrade to `0005_add_active_rfq_claims`, backfill verification, and re-upgrade to `0007` on disposable temp file.

---

## 5. PostgreSQL Verification Status

- **Completed:** SQLAlchemy PostgreSQL 16 DDL compilation across all tables (`test_postgres_compatibility.py`), `BIGINT` verification on all `_paise` columns, PostgreSQL-syntax audit of every Next.js CTE and FastAPI SQL statement, and real `neon.ts` HTTP status/`23505` code/constraint propagation testing.
- **Pending / Not Executed Yet:** **Live PostgreSQL / Neon staging concurrency execution.** Checked host environment (`PG_ENV_PRESENT: []`, `DOCKER_NOT_RUNNING`). Per safety constraints, no connection was made to production Neon and no paid database was created. Live multi-worker PostgreSQL verification of `FOR UPDATE OF rli`, `EvalPlanQual`, `GREATEST`, `jsonb_to_recordset`, `gen_random_uuid()`, `0006` + `0007` upgrades, and fault-injected Neon HTTP writes remains a prerequisite for Phase 1 sign-off.

---

## 6. Database Preservation Evidence

Verified after all Task 10B-R edits and test suites completed:
- `nanjilbuilds.db` **SHA-256 hash:** `ea6b25a7674bb11b4716cff44c262456784ba4331e978e3f67fe2681db115071` (**identical** before and after Task 10B-R).
- **Vendor count in `nanjilbuilds.db`:** **272** (unchanged).
- No migrations were executed against `nanjilbuilds.db` or any Neon database.

---

## 7. Integration Requirements Incorporated

The uploaded specification `NanjilBuilds – Builder API & Webhook Integration(1).html` was preserved in full inside [BUILDER_INTEGRATION_FRAMEWORK.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md), including:
- Generic multi-tenant Builder Integration Framework framing (Amal for Pratap Constructors as first client, zero Amal hardcoding).
- Proposed inbound endpoints (`/api/v1/integrations/requirements`, `/requirements/{id}`, `/rfqs/{id}`, `/rfqs/{id}/quotes`), clearly marked **Proposed / Not Implemented**.
- Purchase Request / Material Indent ingestion with `Idempotency-Key` & `external_ref` duplicate prevention and automatic linked RFQ creation.
- All 3 confirmed vendor distribution models (NanjilBuilds vendors, external builder vendors via app webhook links, or both) with mandatory identity-bound signed tokens and **no automatic WhatsApp/SMS dispatch**.
- Vendor quotation permissions (read-only quantity/unit/specs/delivery; editable rates/GST/brand/delivery/timeline/payment/remarks enforced on server).
- Outbound webhooks (`rfq.created`, `quote.received`, `rfq.completed`) with `X-Nanjil-Timestamp`, HMAC-SHA256 `X-Nanjil-Signature`, `event_id` deduplication, 5-minute replay check, exponential retry schedule (~1m, 5m, 30m, 2h, 12h), delivery logs, manual retry, and strict non-loss isolation if webhook delivery fails.
- Security controls (random hashed API keys shown once, encrypted separate webhook secrets, HTTPS, instant revocation, rate limiting, audit logs without secret leakage).
- Procurement approval rules preserving human comparison and approver-gated PO issuance (zero auto-awarding), plus preserving the distinction between **confirmed** vs **recommended** blueprint rules.
- Planned Builder Portal page (`Builder Portal → Settings → Integrations → API & Webhooks`) explicitly marked **Proposed**.

---

## 8. Existing Components Reused

Codebase compatibility audit identified the following reusable foundations (to extend rather than duplicate):
- **Core Domain Tables:** `organizations`, `users`, `projects`, `requirements` (already stores `source`, `external_id`, `requirement_code`), `requirement_line_items`, `rfqs`, `rfq_line_items`, `active_rfq_line_item_claims`, `rfq_vendor_invitations` (already enforces `ix_rvi_rfq_vendor` and lifecycle timestamps `first_opened_at`/`first_responded_at`), `quotes`, `quote_line_items`, `purchase_orders`, `purchase_order_items`, `document_counters`.
- **Signed Vendor Invitation Auth:** `create_vendor_invite_token` / `verify_vendor_invite_token` ([security.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/core/security.py)) and `signVendorInviteToken` / `verifyVendorInviteToken` ([server-auth.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/lib/server-auth.ts)).
- **Vendor Matching Engine:** `match_vendors_for_requirement` ([procurement.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/procurement.py)) and `VendorCategoryMapping` / `VendorAlias`.
- **Audit Trail:** `AuditLog` (`audit_logs`) & `log_audit_event` / `audit`.
- **Credential & Sync Baseline:** `IntegrationCredential` (`integration_credentials`) and `AmalSyncLog` (`amal_sync_logs`), plus legacy HMAC intake adapter ([amal.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/amal.py)) as the baseline to evolve.
- **Notification Log Separation:** `NotificationLog` (`notification_logs` in [integrations.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/integrations.py)) stays separate from outbound `webhook_deliveries`.

---

## 9. Integration Gaps Remaining

1. **API Credentials & Encryption:** `IntegrationCredential` currently stores plaintext HMAC `secret_key` and lacks hashed Bearer API keys (`api_key_hash`, `key_prefix`, `last_used_at`, `revoked_at`) and generic `integrations` grouping.
2. **Webhook Configuration & Reliable Outbox:** No `webhook_endpoints` (encrypted signing secret, URL, events, toggle) or `webhook_deliveries` retry/backoff worker exists yet.
3. **Amal Adapter Divergence & Schema Bug:** Next.js `amalIndent` (`route.ts:3092`) writes `amal_sync_logs` with column `payload` instead of `request_payload` (`integrations.py:26`) and omits `org_id`, and neither `/amal/webhook/indent` path auto-creates RFQs or stores HTTP `Idempotency-Key` records generically.
4. **External Vendor Scoping:** `rfq_vendor_invitations.vendor_id` requires a row in `vendors` (`vendors` rows currently expose publicly via directory listing unless privacy-scoped).
5. **Quotation Fields for Blueprint Parity:** `quote_line_items.brand` and `quotes.delivery_timeline` columns do not yet exist in SQLAlchemy models.
6. **Unimplemented UI & Endpoints:** None of `/api/v1/integrations/*` or `Builder Portal → Settings → Integrations → API & Webhooks` are implemented yet.
7. **Unconfirmed Business Rules:** Live `quote.received` vs closed-only cadence, `409` vs `200` idempotent replay status code, external PO sync rules, and post-RFQ revision editing require stakeholder sign-off before Phase 4/7/8.

---

## 10. Roadmap and Dependencies

Defined across 11 sequential phases in [BUILDER_INTEGRATION_ROADMAP.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/docs/roadmap/BUILDER_INTEGRATION_ROADMAP.md):
1. Phase 1: Procurement concurrency remediation and PostgreSQL verification *(code fixed; live PG staging run pending)*.
2. Phase 2: Integration framework architecture and schema design *(proposed)*.
3. Phase 3: Builder API credentials and organisation-level authentication *(proposed)*.
4. Phase 4: Inbound requirements API and idempotency *(proposed)*.
5. Phase 5: Automatic requirement/RFQ creation *(proposed)*.
6. Phase 6: Internal and external vendor invitation support *(proposed)*.
7. Phase 7: Vendor quotation integration *(proposed)*.
8. Phase 8: Outbound webhook delivery, signatures and retries *(proposed)*.
9. Phase 9: Builder integration settings UI *(proposed)*.
10. Phase 10: Amal integration testing *(proposed)*.
11. Phase 11: Generic integration documentation for other construction applications *(proposed)*.

---

## 11. Remaining Security and Operational Risks

- **No Live PostgreSQL Staging Execution Yet:** Next.js writable CTEs (`createRfq`, `submitQuote`, `awardQuote`, `closeRfq`) and FastAPI `with_for_update()` / `GREATEST` upserts remain unverified against an actual PostgreSQL server until a disposable staging database is connected.
- **Unmigrated `0001` Schema Stub Constraint:** Fresh empty PostgreSQL databases must initialize tables via `Base.metadata.create_all` before Alembic `0002`–`0007`.
- **Staging Pre-Check for Legacy `purchase_orders`:** Must verify zero duplicate `purchase_orders.quote_id` rows exist in staging/production before running `0007_procurement_concurrency_guards.py`.
- **`IntegrationCredential.secret_key` Legacy Plaintext Storage:** Existing table must be migrated to encrypted secret storage before general builder integration launch (Phase 2/3).
- **Non-Atomic `ensureRfqForRequirement` / `createRequirement` Fallback:** In Next.js (`route.ts`), `createRequirement` + `ensureRfqForRequirement` still executes multi-statement HTTP queries (acceptable today because brand-new line item IDs cannot be claimed elsewhere, and retry error checks are now constraint-scoped, though unifying into a single CTE can be considered later).

---

## 12. Recommended Next Task

**Phase 1 Completion — Controlled PostgreSQL Staging Concurrency Verification:**
Provision or point a **disposable Neon branch or Docker PostgreSQL staging database** (never production), apply base tables + `alembic upgrade head` (`0006` + `0007`), and execute a live multi-worker PostgreSQL concurrency & HTTP fault-injection smoke test covering `createRfq`, `submitQuote`, `awardQuote`, `closeRfq`, high-sequence rollover (`9999 -> 10000`), and `neon.ts` transient `502`/timeout non-replay before committing or beginning Phase 2 integration schema work.
