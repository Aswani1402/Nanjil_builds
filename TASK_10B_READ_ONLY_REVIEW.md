# Task 10B Review — PostgreSQL Correctness Audit

**Audit Scope:** Strict read-only technical review of the Task 10B procurement concurrency and numbering changes across Alembic migrations, SQLAlchemy models/session configuration, FastAPI (`apps/api/src/modules/procurement.py`), Next.js (`apps/web/src/lib/neon.ts`, `apps/web/src/app/api/v1/[...path]/route.ts`), and both regression suites (`apps/api/tests/test_procurement_concurrency.py`, `apps/web/tests/concurrency-regression.test.cjs`).

**Audit Constraints Observed:** No files modified outside this report, no migrations executed, no Neon/production connections opened, and `nanjilbuilds.db` inspected exclusively in SQLite read-only URI mode (`mode=ro`).

---

## 1. Confirmed strengths

1. **Consistent Canonical Lock Ordering Across Procurement State Transitions**
   - FastAPI acquires PostgreSQL `SELECT ... FOR UPDATE` row locks in canonical order:
     - `close_rfq` (`procurement.py:1022-1030`): `_lock_rfq` $\rightarrow$ `_lock_requirement`
     - `submit_quote` (`procurement.py:1518-1524`): `_lock_rfq` $\rightarrow$ `_lock_requirement` $\rightarrow$ `_lock_invitation`
     - `award_quote_and_create_po` (`procurement.py:1689-1702`): `_lock_rfq` $\rightarrow$ `_lock_requirement` $\rightarrow$ `_lock_quote`
   - Next.js writable CTEs use the matching lock sequence inside a single PostgreSQL statement:
     - `closeRfq` (`route.ts:1658-1663`): `target_rfq` (`FOR UPDATE` on `rfqs`)
     - `submitQuote` (`route.ts:2212-2230`): `locked_rfq` $\rightarrow$ `locked_req` $\rightarrow$ `locked_inv`
     - `awardQuote` (`route.ts:2513-2532`): `locked_rfq` $\rightarrow$ `locked_req` $\rightarrow$ `locked_quote`
   - Acquiring `rfqs` first prevents AB-BA deadlocks between concurrent quote submission, RFQ closure, and PO award targeting the same RFQ.

2. **Database-Enforced Uniqueness for Quote-to-PO Issuance**
   - `0007_procurement_concurrency_guards.py` and `packages/db/models/commercial.py:83-85` add `uq_purchase_orders_quote_id` (`UNIQUE` on `purchase_orders(quote_id)`), backing application checks with a hard relational guarantee against issuing two POs for the same quotation.
   - `0007` explicitly aborts with `RuntimeError` if duplicate `purchase_orders.quote_id` rows already exist (`0007_procurement_concurrency_guards.py:85-94`).

3. **Safe Single-Statement CTE Preconditions & Rollback Boundaries**
   - In `submitQuote`, `awardQuote`, and `closeRfq`, downstream DML CTEs (`seq_next`, `ins_quote`, `ins_lines`, `upd_inv`, `upd_req`, `upd_rfq`, `upd_quote`, `ins_po`, `ins_po_items`, `deleted_claims`) depend directly on `eligible` / `upd_*` / `closed_rfq`. When eligibility evaluates to 0 rows, `document_counters` is not incremented (`seq_next` selects `FROM eligible` or `FROM upd_req`), and zero rows are written across all tables.
   - No table row is updated more than once inside any single CTE statement (`rfqs`, `requirements`, `rfq_vendor_invitations`, `quotes`, `document_counters`, `purchase_orders`, `purchase_order_items`, `active_rfq_line_item_claims` are each mutated in at most one CTE).
   - FastAPI executes multi-row quote insertion and PO creation within one SQLAlchemy transaction (`db.commit()` only at the end of the `try` block, `db.rollback()` on any exception).

4. **Shared Monotonic Counter Table (`document_counters`) with Historical Floor Seeding**
   - FastAPI (`procurement.py:167-193`) and Next.js (`route.ts:144-167`, `2136-2167`, `2426-2457`) share the same `document_counters` key convention (`QTE-NGL-YYYY-`, `PO-NGL-YYYY-`, `RFQ-NGL-YYYY-`, `REQ-YYYYMMDD-`) and `GREATEST(document_counters.last_value, floor_val) + 1` floor-preserving upsert.
   - Counter contention is isolated per `counter_key`: creating requirements/RFQs does not block concurrent quote submissions or PO awards.

5. **Targeted Constraint Classification on PO Quote Collision**
   - Both `awardQuote` (`route.ts:2629-2631`) and `award_quote_and_create_po` (`procurement.py:1831-1834`) inspect constraint names/tokens and refuse to retry on `uq_purchase_orders_quote_id`, converting it directly to HTTP `400 "This quotation has already been awarded."`, while retrying only on `po_number` unique violations up to 5 attempts.

---

## 2. Critical correctness issues

### Critical Issue 1 — `neon.ts` Auto-Retries All Next.js Writable `WITH` CTEs (`submitQuote`, `awardQuote`, `closeRfq`)
- **Location:** `apps/web/src/lib/neon.ts:30-32` and `67-76`
- **Code Observed:**
  ```ts
  // Reads are safe to retry; writes are executed once to avoid duplicate inserts.
  const isRead = /^\s*(select|with)\b/i.test(query);
  const maxAttempts = isRead ? 3 : 1;
  ```
  And in the retry loop (`lines 67-74`):
  ```ts
  const retryable = res.status >= 500 || res.status === 429;
  if (!retryable || attempt === maxAttempts - 1) {
    throw lastError;
  }
  } catch (error: any) {
    lastError = error;
    if (attempt === maxAttempts - 1) throw error;
  }
  ```
- **Why This Fails in PostgreSQL / Neon HTTP:**
  1. Every atomic Next.js mutation introduced in Task 10B (`closeRfq` at `route.ts:1658`, `submitQuote` at `route.ts:2212`, `awardQuote` at `route.ts:2513`) starts with `with ...` (`with target_rfq as ...`, `with locked_rfq as ...`).
  2. `isRead` matches `/^\s*(select|with)\b/i`, setting `maxAttempts = 3` for all three write endpoints.
  3. Because `throw lastError` (`line 69`) is inside the `try` block, `catch (error)` (`line 71`) intercepts **every** thrown error—including non-retryable 4xx database errors (`23505`, constraint errors)—and retries up to 3 times (`250ms + 500ms` backoff) before surfacing the error to `route.ts`.
  4. **Duplicate Quote Insertion on Transient Network/5xx Error:** If `submitQuote` commits in PostgreSQL and Neon's HTTP endpoint returns a transient `502`/`504`/`429` or the serverless TCP connection resets before the HTTP response is received, `sql()` replays the entire `WITH locked_rfq ... ins_quote ...` statement up to 3 times. Because `(rfq_id, vendor_id)` intentionally allows multiple quotes (revisions), PostgreSQL will commit **2 or 3 duplicate quote records** from a single vendor `POST`, each receiving a new `qte_*` ID and consuming a new `QTE-NGL-YYYY-*` sequence number.
  5. **Spurious Failure on `awardQuote` Retry:** If `awardQuote` commits in PostgreSQL and hits a transient response error, `sql()` replays `awardQuote`; the second attempt sees `rfq.status = 'awarded'` and returns `po_id = null`, causing the client to receive **HTTP 400 `"This quotation has already been awarded."`** even though the PO was created.
  6. **Why Tests Missed It:** `apps/web/tests/concurrency-regression.test.cjs:457-465` mocks `@/lib/neon` (`sql` and `sqlOne`) with an in-memory function, completely bypassing `realNeon.sql`.

### Critical Issue 2 — PostgreSQL `lpad(..., 4, '0')` Truncates Document Numbers $\ge 10{,}000$
- **Location:** `apps/web/src/app/api/v1/[...path]/route.ts:2174` (`submitQuote`) and `route.ts:2466` (`awardQuote`)
- **Code Observed:**
  - `submitQuote`: `$14 || lpad(s.last_value::text, 4, '0')`
  - `awardQuote`: `$8 || lpad(s.last_value::text, 4, '0')`
- **Why This Fails in PostgreSQL:**
  - Unlike Python `f"{int(next_val):04d}"` (`procurement.py:192`) and JS `.padStart(4, "0")` (`route.ts:158`), PostgreSQL's `lpad(text, 4, '0')` **truncates strings longer than 4 characters**: `lpad('10000', 4, '0')` evaluates to `'1000'`.
  - Once `last_value` reaches `10000`, `submitQuote` and `awardQuote` will generate `QTE-NGL-YYYY-1000` / `PO-NGL-YYYY-1000` (already existing), failing with `23505` until all 5 retries exhaust and throwing HTTP `500` permanently.
  - Note that `concurrency-regression.test.cjs:302,406` masks this bug by using JS `.padStart(4, "0")` in the mock instead of PostgreSQL `lpad` semantics.

---

## 3. Potential race conditions still present

1. **`awardQuote` `existing_pos` Stale Statement Snapshot (`route.ts:2533-2537` vs `EPQ`)**
   - In `awardQuote`, `locked_rfq`, `locked_req`, and `locked_quote` use `FOR UPDATE` (which triggers PostgreSQL `READ COMMITTED` EvalPlanQual re-reads when unblocked), whereas `existing_pos` reads `purchase_orders` **without locking** under the initial statement snapshot.
   - Because all PO writes also update `rfqs.status = 'awarded'` under `locked_rfq FOR UPDATE`, `eligible` still catches concurrent `awardQuote` races via `lower(r.status) in ('open', 'issued', 'active', 'submitted')`. However, if an active PO ever existed alongside an `'open'` RFQ and raced cleanly, `existing_pos` would observe the pre-lock snapshot (`0`). Additionally, Migration `0007` enforces `UNIQUE(quote_id)` (`uq_purchase_orders_quote_id`) but has **no partial unique index on `purchase_orders(rfq_id) WHERE lower(status) <> 'cancelled'`**, so database constraints alone do not forbid awarding two *different* quotes on the same RFQ if another code path omits `locked_rfq FOR UPDATE`.

2. **FastAPI `create_rfq` `db.rollback()` Releases `FOR UPDATE` Lock Mid-Retry (`procurement.py:755-846`)**
   - `create_rfq` acquires `RequirementLineItem` `with_for_update()` at `line 759` and checks `existing_open_links` at `lines 761-769`.
   - Inside the `rfq_number` allocation loop (`lines 787-809`), if `db.flush()` triggers an `IntegrityError`, `db.rollback()` (`line 804`) **ends the PostgreSQL transaction and releases the `FOR UPDATE` row locks** on `RequirementLineItem` (as well as rolling back earlier session state), yet the loop continues to `attempt + 1` without re-acquiring `with_for_update()` or re-checking `existing_open_links`.
   - On PostgreSQL, `ActiveRFQLineItemClaim` primary-key `IntegrityError` at `db.commit()` (`lines 838-846`) still prevents double-claiming across workers (converting to HTTP 400), though an extra orphaned attempt/conflict error path occurs if an `rfq_number` retry triggers.

3. **Non-Atomic `createRfq` and `createRequirement` / `ensureRfqForRequirement` Over Neon HTTP (`route.ts:868-924`, `976-1039`, `1486-1578`)**
   - While outside the three Task 10B endpoints (`submitQuote`, `awardQuote`, `closeRfq`), `createRfq` in Next.js still performs separate auto-committed HTTP statements: pre-check `active_rfq_line_item_claims` (`line 1488`), `insert into rfqs` (`line 1520`), loop `insert into rfq_line_items` (`line 1542`), then `insert into active_rfq_line_item_claims` (`line 1546`). Two concurrent `createRfq` calls for the same line item allow the losing request to persist an orphaned `rfqs` (`status='open'`) row and `rfq_line_items` before failing on `active_rfq_line_item_claims` PK.

4. **Pre-Migration Unmigrated Schema Fallback Race (`document_counters` Absent)**
   - Both FastAPI (`procurement.py:174-193`) and Next.js (`route.ts:146-166`) fall back to `floor_val + 1` (`SELECT MAX` + 1) when `document_counters` does not exist yet. Under high concurrency (>5 simultaneous workers) before Migration `0007` is applied, workers read identical `floor_val` and contend on `quote_number`/`po_number` unique indexes until retries exhaust (`maxAttempts = 5`).

---

## 4. SQL-level findings

1. **Snapshot & EPQ Trace — `submitQuote` (`route.ts:2212-2290`)**
   - Lock DAG: `locked_rfq` (`rfqs`) $\rightarrow$ `locked_req` (`requirements`) $\rightarrow$ `locked_inv` (`rfq_vendor_invitations`).
   - All three row locks use `FOR UPDATE`, ensuring PostgreSQL `READ COMMITTED` `EPQ` refreshes `rfq.status`, `rfq.submission_deadline`, `req.status`, and `inv.status` before `eligible` is evaluated.
   - `upd_inv` (`lines 2114-2125`) performs `INSERT INTO rfq_vendor_invitations ... ON CONFLICT (rfq_id, vendor_id) DO UPDATE`. Verified that `packages/db/models/procurement.py:103` and the local database define `UNIQUE INDEX ix_rvi_rfq_vendor ON rfq_vendor_invitations(rfq_id, vendor_id)`, matching the conflict target. Because `eligible` inner-joins `locked_inv`, only an existing locked invitation row is updated; `locked_inv` (`FOR UPDATE`) + `upd_inv` updates the same row in distinct logical phases (`SELECT FOR UPDATE` followed by one `UPDATE`), avoiding PostgreSQL's same-command double-modification error.
   - `ins_lines` (`lines 2242-2266`) uses `jsonb_to_recordset($12::jsonb)` with `nullif(x.requirement_line_item_id, '')`; nullable `requirement_line_item_id` passes cleanly when JSON `null` or `""`.
   - `valid_until` uses `nullif($9, '')::date`: invalid non-ISO date strings from an unvalidated client payload raise SQL error `22007` (500) rather than HTTP 400.

2. **Snapshot & EPQ Trace — `awardQuote` (`route.ts:2513-2612`)**
   - Lock DAG: `locked_rfq` (`rfqs`) $\rightarrow$ `locked_req` (`requirements`) $\rightarrow$ `locked_quote` (`quotes`).
   - Single-update guarantee: `upd_rfq` modifies `rfqs` once, `upd_quote` modifies `quotes` once, `upd_req` modifies `requirements` once, `seq_next` modifies `document_counters` once, `ins_po` inserts `purchase_orders` once, and `ins_po_items` inserts `purchase_order_items` once.
   - Precondition & `RETURNING` wiring: `upd_rfq` requires `eligible` (1 row); `upd_quote` joins `eligible, upd_rfq`; `upd_req` joins `eligible, upd_quote`; `seq_next` selects `from upd_req`; `ins_po` joins `eligible`, `upd_rfq`, `upd_quote`, `upd_req`, and `seq_next`; `ins_po_items` joins `ins_po`. Outer `SELECT` returns `po.id as po_id`, and `route.ts:2646-2665` verifies `!result.po_id` and derives exact 400 messages from the `EPQ`-refreshed `locked_rfq` / `locked_quote` statuses.
   - `ins_po_items` uses `gen_random_uuid()` (`route.ts:2585`), which is built-in since PostgreSQL 13 (compatible with Neon PG 15–17; would require `pgcrypto` only on PG $\le 12$).

3. **Snapshot & EPQ Trace — `closeRfq` (`route.ts:1658-1688`)**
   - `target_rfq` locks matching `rfqs` row (`where id = $1 or rfq_number = $1 for update`). `closed_rfq` updates `rfqs` (`status = 'closed'`) where `lower(t.status) not in ('awarded', 'cancelled')`. `deleted_claims` deletes `active_rfq_line_item_claims` using `closed_rfq`.
   - When `awardQuote` beats `closeRfq`, `EPQ` refreshes `target_rfq.status = 'awarded'`, `closed_rfq` returns 0 rows, `deleted_claims` deletes 0 rows, and `route.ts:1698` returns HTTP `400 "Cannot close an RFQ that has already been awarded."`
   - Note: `closeRfq` does not reject closing an already `'closed'` or `'expired'` RFQ (re-closing returns `200` with `released_claims_count: 0`), whereas FastAPI `close_rfq` behaves identically (`procurement.py:1032-1045`).

4. **FastAPI `IntegrityError` Exception Mapping Over-Broad (`procurement.py:1570-1577`, `1829-1838`)**
   - In `submit_quote` (`lines 1574-1577`) and `award_quote_and_create_po` (`lines 1835-1838`), any non-matching `IntegrityError` (e.g., FK failure on `requirement_line_item_id`, `NOT NULL` constraint error) is caught and re-raised as HTTP `409 "Could not persist quotation due to a concurrent numbering conflict"` / `"concurrent database conflict"`, misreporting schema/input integrity errors as concurrency conflicts.

5. **PostgreSQL Unindexed Pattern Scan Risk on `LIKE` Subqueries & Per-Request Metadata Reflection**
   - Next.js `seq_next` executes the `SELECT max(case when substring(...) ~ '^[0-9]+$' ...) FROM quotes/purchase_orders WHERE ... LIKE $15` subquery **twice** per CTE execution (inside both the `INSERT` and `ON CONFLICT DO UPDATE` clauses). Under PostgreSQL non-`C` locales (such as `en_US.UTF-8`), a standard unique B-tree index on `quote_number`/`po_number` does not accelerate `LIKE 'prefix%'` unless `text_pattern_ops` is used (acceptable at low row counts, sequential scan at large scale).
   - FastAPI `_has_document_counters_table` (`procurement.py:144-150`) invokes `inspect(db.bind).has_table("document_counters")` on every counter allocation without caching, adding a `pg_catalog` metadata roundtrip per `generate_*` call.
   - `packages/db/models/commercial.py:62` keeps `index=True` on `PurchaseOrder.quote_id` alongside `Index("uq_purchase_orders_quote_id", "quote_id", unique=True)` at `line 84`, producing redundant `ix_purchase_orders_quote_id` + `uq_purchase_orders_quote_id` indexes on fresh `Base.metadata.create_all` builds.

---

## 5. Migration risks

Inspected `packages/db/alembic/versions/0007_procurement_concurrency_guards.py` (1–109) and simulated `_extract_prefix_maxima` in read-only mode against `nanjilbuilds.db`:

1. **Verified Local Data Audit (`nanjilbuilds.db`, read-only):**
   - Current `alembic_version`: **`0005_add_active_rfq_claims`** (both `0006_add_invitation_lifecycle_timestamps` and `0007_procurement_concurrency_guards` are pending).
   - `purchase_orders` duplicate `quote_id`: **0 rows** (`uq_purchase_orders_quote_id` will succeed without error).
   - `purchase_orders` `NULL quote_id`: **0 rows**. Duplicate `rfq_id`: **0 rows**.
   - `_extract_prefix_maxima` simulation against all rows (0 non-matching rows in every table):
     - `quotes.quote_number`: 32 rows, 0 non-matching $\rightarrow$ `QTE-NGL-2026-: 32`
     - `purchase_orders.po_number`: 11 rows, 0 non-matching $\rightarrow$ `PO-NGL-2026-: 11`
     - `rfqs.rfq_number`: 24 rows, 0 non-matching $\rightarrow$ `RFQ-NGL-2026-: 24`
     - `requirements.requirement_code`: 200 rows across 7 date prefixes, 0 non-matching $\rightarrow$ maxima `REQ-20261127-: 165`, `REQ-20261128-: 24`, `REQ-20261210-: 1`, `REQ-20261215-: 2`, `REQ-20261218-: 1`, `REQ-20261220-: 1`, `REQ-20261225-: 6`.

2. **Migration Risks & Operational Caveats on PostgreSQL:**
   - **Bootstrap Prerequisite (`0001_initial_schema.py` is a no-op `pass`):** A brand-new empty PostgreSQL staging database cannot build schema from Alembic `0001` alone; `Base.metadata.create_all` (via `init_db()`) must initialize base tables before stamping/running Alembic `0002`–`0007`.
   - **Downgrade Destructiveness:** `0007` downgrade drops `uq_purchase_orders_quote_id` and `document_counters`. Wait-less safe for existing rows, though any counters created post-upgrade are lost on downgrade.
   - **Regex / Integer Overflow Tolerance in `_extract_prefix_maxima` (`line 26`):** `parts[1].isdigit()` accepts Unicode digits (e.g. superscripts or full-width digits in Python) that `int()` or Postgres `~ '^[0-9]+$'` might treat differently; also uses `BigInteger` (`server_default='0'`) so suffixes fit cleanly up to signed 64-bit max.
   - **Idempotency & Non-Destructive Backfill:** `upgrade()` checks `tables` and `existing_indexes`, inserts or advances `last_value` only if `existing[0] < val`, and leaves all historical quotes/POs intact.
   - **Staging Duplicate Check Required:** While local `nanjilbuilds.db` has 0 duplicate `purchase_orders.quote_id`, any staging/production Neon database with legacy duplicate PO rows on the same `quote_id` will fail `upgrade()` at `line 92` until manually deduplicated.

---

## 6. Counter-allocation findings

1. **Atomic Lock Serialization Once `document_counters` Exists:**
   - **FastAPI (`procurement.py:167-193`)** and **Next.js `allocateSequential` (`route.ts:144-167`)** and **Next.js CTE `seq_next` (`route.ts:2136-2167`, `2426-2457`)** all execute `INSERT INTO document_counters ... ON CONFLICT (counter_key) DO UPDATE SET last_value = GREATEST(document_counters.last_value, floor_val) + 1 RETURNING last_value`.
   - Under PostgreSQL `READ COMMITTED`, concurrent upserts on the same `counter_key` serialize on that `document_counters` row lock, and `EPQ` sees the newly committed `last_value` even on first creation of a new year/day `counter_key`.
   - Because `document_counters` is updated after `rfqs`/`requirements`/`quotes` locks in `submitQuote` and `awardQuote`, no deadlock cycle exists across document types.

2. **Counter Defects & Gaps:**
   - **`lpad(..., 4, '0')` Truncation Above 9,999 (`route.ts:2174`, `route.ts:2466`):** Breaks uniqueness in PostgreSQL at `10000` (see Critical Issue 2).
   - **Next.js `sql()` Replays `seq_next` on Retry (`neon.ts:31-32`):** Transient 5xx/network retries burn counter values and create duplicate quotes (see Critical Issue 1).
   - **FastAPI Holds Counter Row Lock Until End of Transaction:** `generate_quote_number` (`procurement.py:1537`) and `generate_po_number` (`procurement.py:1774`) update `document_counters` before inserting line items and `db.commit()`. Concurrent submissions/awards across *different* RFQs in the same year serialize behind the active FastAPI transaction holding `QTE-NGL-YYYY-` or `PO-NGL-YYYY-`.
   - **Duplicate Non-Atomic Helpers Left in `neon.ts`:** `neon.ts:157-191` still exports legacy non-atomic `nextSequential` and `nextSequential3` (`SELECT` scan without `document_counters`). `route.ts:169-175` defines same-named wrappers that delegate to `allocateSequential`, shadowing the `neon.ts` exports inside `route.ts`, though leaving the unsafe helpers exported in `neon.ts` is an import footgun.

---

## 7. Test coverage limitations

### FastAPI Suite (`apps/api/tests/test_procurement_concurrency.py` — 8 tests)
Every test runs against **SQLite** (`nanjilbuilds.db` or `SessionLocal` configured by `conftest.py` / environment) and **inside one Python process**, where `_quote_submit_lock = threading.Lock()` (`procurement.py:30`, acquired at `1020`, `1515`, `1686`) serializes threads in Python memory before database queries run, and `.with_for_update()` is skipped (`if db.bind.dialect.name == "postgresql"`):

1. `test_concurrent_quote_submissions_and_revisions_preserve_unique_numbers` (`lines 172-210`) — **SQLite-only multi-threaded test (process-mutex serialized)**; does not test PostgreSQL `FOR UPDATE`, `GREATEST`, or multi-worker DB concurrency.
2. `test_quote_number_unique_constraint_retry_and_floor_recovery` (`lines 213-236`) — **Unit-level fault-injection test on SQLite**; monkeypatches `generate_quote_number` to return duplicate values sequentially; does not exercise Postgres `pgcode == "23505"` detection.
3. `test_quote_submission_races_and_after_close_or_deadline` (`lines 239-291`) — **SQLite-only multi-threaded race + unit deadline check**; serialized in Python by `_quote_submit_lock`, not PostgreSQL `EPQ`.
4. `test_quote_submission_rollback_on_line_item_or_invitation_failure` (`lines 294-349`) — **Fault-injection rollback unit test on SQLite** (`before_flush` hook + `monkeypatch` on `_record_invitation_quoted`).
5. `test_concurrent_duplicate_award_same_and_different_quotes_and_post_award_quote` (`lines 352-418`) — **SQLite-only multi-threaded test (process-mutex serialized)**; verifies single PO per quote/RFQ under Python thread lock, not multi-process PostgreSQL locking.
6. `test_award_vs_close_race_and_award_after_close` (`lines 421-460`) — **SQLite-only multi-threaded race test (process-mutex serialized)**; does not test PostgreSQL `FOR UPDATE` + `EPQ`.
7. `test_award_rollback_on_po_and_po_item_and_status_failures` (`lines 463-493`) — **Fault-injection rollback unit test on SQLite**; note that despite its name (`and_status_failures`), it injects `before_flush` failures only for `PurchaseOrder` and `PurchaseOrderItem` (`lines 466-469`), not RFQ/Quote/Requirement status update failures.
8. `test_po_number_concurrent_generation_and_historical_preservation` (`lines 496-547`) — **SQLite-only multi-threaded + fault-injection + local-DB baseline check**; monkeypatches `generate_po_number` on first call (`col_lock`) and checks pre-existing uninvited quotes/PO counts in the SQLite test database.

### Next.js Suite (`apps/web/tests/concurrency-regression.test.cjs` — 5 tests)
The suite mocks `@/lib/neon` (`lines 456-465`) using in-memory JS arrays and an async `withRfqRowLock` promise mutex (`lines 58-70`). No SQL statements are parsed or executed by PostgreSQL, and `neon.ts` HTTP transport/retry code (`lines 23-80`) is completely bypassed:

1. `"handles concurrent quote submissions from multiple vendors with monotonic numbers beyond historical 0032"` (`lines 530-551`) — **Mocked SQL test** (tests JS handler flow against in-memory arrays; does not execute real `WITH` CTEs, `jsonb_to_recordset`, or `neon.ts:sql()`).
2. `"retries quote_number unique constraint (23505) up to bound and never swallows non-unique errors"` (`lines 553-590`) — **Mocked SQL / Unit-level error-handling test** (throws synthetic JS objects with `code: "23505"`).
3. `"blocks submitQuote racing with closeRfq when RFQ transitions to closed between pre-check and CTE lock"` (`lines 592-611`) — **Mocked SQL race simulation** (fires `beforeLockedQuoteCte` callback before `withRfqRowLock`, emulating `READ COMMITTED` serialization in JS).
4. `"prevents concurrent double-award on same quote and competing quotes, and stops award vs close race"` (`lines 613-651`) — **Mocked SQL race simulation** (serializes concurrent promises via `withRfqRowLock` and injects `beforeLockedAwardCte`).
5. `"enforces uq_purchase_orders_quote_id non-retry and rolls back atomically on award CTE error"` (`lines 653-681`) — **Mocked SQL fault-injection test** (`failNextAwardCte` throws before mutating in-memory arrays at `lines 347-350`, so PostgreSQL intra-statement rollback is not exercised; unmigrated fallback test likewise runs in JS).

### Key Untested Real-PostgreSQL Scenarios
- **Zero tests ran against a live PostgreSQL / Neon instance** (`EPQ`, `with_for_update()`, `GREATEST()`, `jsonb_to_recordset`, `gen_random_uuid()`, `lpad`, `ON CONFLICT (rfq_id, vendor_id)`).
- **`neon.ts` HTTP retry behavior under `WITH` CTEs** was completely untested because `patchedNeon` replaced `realNeon.sql`.
- **PostgreSQL `lpad(..., 4, '0')` behavior for counter values $\ge 10{,}000$** was masked by `.padStart(4, "0")` in the mock.
- **Cross-stack mixed contention** (simultaneous FastAPI + Next.js submissions/awards sharing the same Neon PostgreSQL `document_counters` and `rfqs` rows).

---

## 8. PostgreSQL staging prerequisites

Before running or trusting Task 10B in PostgreSQL staging or production:

1. **Fix Blocking `neon.ts` `WITH` CTE Retry Defect (`apps/web/src/lib/neon.ts:31-32`, `67-75`):**
   - Stop treating all `WITH ...` queries as read-only (`isRead`). Require an explicit read-only flag or detect data-modifying CTEs (`INSERT`/`UPDATE`/`DELETE`) so `submitQuote`, `awardQuote`, and `closeRfq` execute with `maxAttempts = 1`.
   - Separate non-retryable HTTP 4xx/DB errors (`!retryable`) from the network `catch` block so SQL constraint errors (`23505`, `22007`, etc.) fail fast without retrying inside `sql()`.
2. **Fix PostgreSQL `lpad` Truncation Above 9,999 (`route.ts:2174`, `route.ts:2466`):**
   - Replace `lpad(s.last_value::text, 4, '0')` with non-truncating padding (`case when length(s.last_value::text) >= 4 then s.last_value::text else lpad(s.last_value::text, 4, '0') end`).
3. **Database Initialization & Pre-Migration Duplicate Check:**
   - Ensure the target PostgreSQL staging database already has base tables (from existing schema or `Base.metadata.create_all` before stamping `0001`), because `0001_initial_schema.py` is an empty stub.
   - Verify `SELECT quote_id, COUNT(*) FROM purchase_orders GROUP BY quote_id HAVING COUNT(*) > 1;` returns 0 rows on staging/production before running `alembic upgrade head` (`0006` + `0007`).
   - Confirm `ix_rvi_rfq_vendor` (`UNIQUE(rfq_id, vendor_id)`) exists on `rfq_vendor_invitations` in PostgreSQL staging so `submitQuote`'s `ON CONFLICT (rfq_id, vendor_id)` succeeds (`42P10` check).
4. **Verify `packages/db/session.py` Host Resolution for Staging:**
   - `packages/db/session.py:59-68` resolves `DATABASE_URL` hostname on port `5432` and falls back to hardcoded IP `3.147.219.177`; verify DNS resolution and port connectivity match the staging PostgreSQL/Neon branch endpoint.
5. **Run Real Multi-Process Concurrency Smoke Tests on PostgreSQL Staging:**
   - Execute concurrent `submitQuote`, `awardQuote`, and `closeRfq` calls against the actual Neon/PostgreSQL staging database via both FastAPI multi-worker processes and Next.js (`neon.ts` HTTP SQL) — including injected Neon HTTP `502`/timeout failures after commit — before clearing for production.

---

## 9. Final verdict

**FAIL** — **Do not promote Task 10B to production (and remediate blocking Next.js defects before PostgreSQL staging sign-off).**

While the canonical PostgreSQL lock ordering (`rfqs -> requirements -> ...`), single-statement CTE structure, Migration `0007` backfill compatibility against local data, and FastAPI transactional rollback paths are well-designed, **`apps/web/src/lib/neon.ts:31-32` and `68-74` misclassify all three writable `WITH` CTEs (`submitQuote`, `awardQuote`, `closeRfq`) as retryable reads (`maxAttempts = 3`)**, reintroducing the exact duplicate-quote risk Task 10B was meant to eliminate whenever Neon HTTP experiences a transient 5xx/network/timeout error after commit—a critical bug completely hidden by mocking `@/lib/neon` in `concurrency-regression.test.cjs`. In addition, PostgreSQL `lpad(..., 4, '0')` in `route.ts:2174,2466` breaks sequence numbers at $\ge 10{,}000$, and zero tests have executed against a real PostgreSQL engine. Fix `neon.ts` and the `lpad` expression first, then complete PostgreSQL staging verification.
