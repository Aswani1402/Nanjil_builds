# NanjilBuilds — Builder Integration Framework Roadmap

**Document Status:** Proposed Implementation Roadmap (Phases 2–11 Not Implemented; Phase 1 Pending Live PostgreSQL Verification)  
**Companion Specification:** [BUILDER_INTEGRATION_FRAMEWORK.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md)  
**Scope:** Staged delivery plan to enable external builder ERP/app integrations (beginning with Amal for Pratap Constructors) on top of concurrency-hardened NanjilBuilds procurement.

> [!IMPORTANT]
> No unimplemented phase in this roadmap is complete. Do **not** begin Phase 2+ code, API, webhook, UI, or Alembic schema work until Phase 1 live PostgreSQL staging verification passes sign-off.

---

## Dependency Overview

```text
Phase 1 (Concurrency Remediation & PG Staging Verification)
   └──▶ Phase 2 (Integration Architecture & Schema Design)
           └──▶ Phase 3 (API Credentials & Org Auth)
                   └──▶ Phase 4 (Inbound Requirements API & Idempotency)
                           └──▶ Phase 5 (Automatic Requirement / RFQ Creation)
                                   ├──▶ Phase 6 (Internal & External Vendor Invitations)
                                   │       └──▶ Phase 7 (Vendor Quotation Integration)
                                   │               └──▶ Phase 8 (Outbound Webhooks, Signatures & Retries)
                                   └──▶ Phase 9 (Builder Integration Settings UI) ◀── Phase 3, 6, 8
                                                   └──▶ Phase 10 (Amal End-to-End Integration Testing)
                                                           └──▶ Phase 11 (Generic Builder Integration Documentation)
```

---

## Phase 1 — Procurement Concurrency Remediation & PostgreSQL Verification
- **Current Status:** Local code remediations applied (Task 10B-R); SQLite and mocked-SQL tests executed; **live PostgreSQL staging verification pending (not complete)**.
- **Dependencies:** Task 10B review findings (`TASK_10B_READ_ONLY_REVIEW.md`).
- **Deliverables:**
  - Safe read/write SQL classification in `apps/web/src/lib/neon.ts` (zero blind retries on writable `WITH` CTEs; `NeonSqlError` commit-outcome differentiation).
  - Non-truncating document sequence formatting (`>= 10,000`) across FastAPI and Next.js (`submitQuote`, `awardQuote`, `createRfq`).
  - Savepoint (`begin_nested`) retry isolation and scoped `IntegrityError` handling in FastAPI (`create_rfq`, `create_requirement`, `submit_quote`, `award_quote_and_create_po`).
  - Single-statement atomic PostgreSQL CTE for `createRfq` in Next.js.
  - Live PostgreSQL staging test run of Alembic `0006` + `0007` and multi-worker concurrent procurement smoke suite.
- **Security Checks:**
  - Verify signed-link / invitation-bound vendor enforcement and Task 9 RFQ confidentiality remain intact under concurrent requests.
  - Verify uncertain write outcomes return explicit failure (`HTTP 503` / `commitOutcomeUncertain`) without replaying quotes or POs.
- **Tests:**
  - Real PostgreSQL multi-process contention tests (`submitQuote`, `awardQuote`, `closeRfq`, `createRfq`, high sequence boundary `9999 -> 10000`, fault-injected Neon HTTP 502 after commit).
- **Completion Criteria:** Zero duplicate quotes/POs or orphaned RFQs across live PostgreSQL concurrency runs; zero regressions in security or workflow suites.

---

## Phase 2 — Integration Framework Architecture & Schema Design
- **Current Status:** **Proposed / Not Started** (specification drafted in [BUILDER_INTEGRATION_FRAMEWORK.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md)).
- **Dependencies:** Phase 1 complete.
- **Deliverables:**
  - Confirm open business decisions from blueprint Section 10 (`quote.received` real-time push vs batch, manual PO approval gate vs future external PO sync, `409` vs `200` duplicate idempotency contract, post-RFQ edit revisions).
  - Finalized SQLAlchemy models and additive Alembic migration plan extending/evolving `integration_credentials`, unifying `amal_sync_logs` / `inbound_idempotency_records`, adding `integrations`, `webhook_endpoints`, `webhook_deliveries`, `external_vendor_references`, `rfq_vendor_invitations` external linkage, and `quote_line_items.brand` / `quotes.delivery_timeline`.
  - Clean migration path for `apps/api/src/modules/amal.py` (`X-Amal-*` HMAC) and Next.js `amalIndent` column drift fix (`request_payload` vs `payload`).
- **Security Checks:**
  - Confirm API keys are hashed-only, webhook signing secrets use authenticated encryption at rest, and external builder vendors cannot leak into public vendor discovery.
- **Tests:**
  - Alembic upgrade/downgrade cycle test on isolated PostgreSQL staging database + DDL dialect compatibility tests.
- **Completion Criteria:** Architecture & schema ADR signed off; isolated Alembic migration (`upgrade`/`downgrade` with existing rows preserved) passes cleanly.

---

## Phase 3 — Builder API Credentials & Organisation-Level Authentication
- **Current Status:** **Proposed / Not Started**.
- **Dependencies:** Phase 2 complete.
- **Deliverables:**
  - Self-service API key generation (`nb_live_...`), prefix storage, constant-time hash verification, one-time display token contract, rotation, and instant revocation APIs scoped to authenticated builder admins/buyers.
  - Unified FastAPI & Next.js integration auth middleware resolving authoritative `(integration_id, org_id)`, rejecting deactivated/revoked keys (`401`/`403`), enforcing HTTPS, enforcing per-integration rate limits (`429`), and updating `last_used_at`.
  - Immutable `audit_logs` events for credential lifecycle without exposing key material.
- **Security Checks:**
  - Cross-tenant negative check: key belonging to Org A fails (`401`/`403`) on Org B resources.
  - Plaintext API keys and HMAC secrets never logged in console logs, DB error payloads, or `audit_logs`.
- **Tests:**
  - Auth failure tests (missing, malformed, wrong-org, revoked, rotated keys), rate-limit (`429`) tests, and non-leakage log assertions.
- **Completion Criteria:** Both FastAPI and Next.js enforce identical Bearer API key authentication, instant revocation, and zero secret persistence in plaintext.

---

## Phase 4 — Inbound Requirements API & Idempotency
- **Current Status:** **Proposed / Not Started**.
- **Dependencies:** Phase 3 complete.
- **Deliverables:**
  - Proposed endpoints implemented behind integration auth:
    - `POST /api/v1/integrations/requirements`
    - `GET /api/v1/integrations/requirements/{id}`
  - Server-side payload validation (`422`: material name, `quantity > 0`, unit, required delivery details, project mapping/fallback scoped to `org_id`).
  - Transactional `Idempotency-Key` + `(integration_id, external_ref)` duplicate protection returning the original requirement cleanly without double creation.
- **Security Checks:**
  - Verify inbound requests always treat payload as Purchase Request / Material Indent (never create a PO).
  - Verify conflicting payload under a reused `Idempotency-Key` or cross-org `project` reference fails closed.
- **Tests:**
  - Concurrent duplicate submission tests with identical `Idempotency-Key` / `builder_reference` across multiple PostgreSQL workers.
  - Validation rejection tests (`<= 0` qty, missing unit, empty items) returning `422` and cross-org project rejection (`403`/`404`).
- **Completion Criteria:** Concurrent identical external indents produce exactly one `Requirement` record and one `Requirement` line-item set in PostgreSQL.

---

## Phase 5 — Automatic Requirement / RFQ Creation
- **Current Status:** **Proposed / Not Started**.
- **Dependencies:** Phase 4 complete; Phase 1 atomic `createRfq` / `document_counters`.
- **Deliverables:**
  - Transactional orchestration creating `Requirement`, `RequirementLineItem`, canonical `RFQ` (`RFQ-NGL-YYYY-NNNN`), `RFQLineItem`, and `ActiveRFQLineItemClaim` cleanly in PostgreSQL when an integration requirement is ingested.
  - `GET /api/v1/integrations/rfqs/{id}` exposing integration-scoped RFQ details and line items.
- **Security Checks:**
  - Enforce `ActiveRFQLineItemClaim` protection so line items cannot be double-claimed into competing open RFQs.
  - Verify `GET /api/v1/integrations/rfqs/{id}` never returns another organisation's RFQs.
- **Tests:**
  - End-to-end integration intake asserting atomic creation of `REQ-*` + `RFQ-NGL-*` + `active_rfq_line_item_claims`, with rollback on injected errors.
- **Completion Criteria:** Inbound requirement ingestion reliably returns `{ nanjil_requirement_id, nanjil_rfq_id, status: "rfq_created" }` with zero partial state on failure.

---

## Phase 6 — Internal & External Vendor Invitation Support
- **Current Status:** **Proposed / Not Started**.
- **Dependencies:** Phase 5 complete.
- **Deliverables:**
  - Support all three vendor distribution models on RFQ dispatch: (A) NanjilBuilds directory vendors, (B) Builder's external vendors (`external_vendor_references`), and (C) Both.
  - Generate unique identity-bound signed links (`/quote/{rfq_id}?t=<signed_token>`) linked to individual `rfq_vendor_invitations` records for every internal and external vendor.
  - Surface external vendor signed links in `rfq.created` webhook payloads so external builder apps (e.g., Amal) can distribute links via their own channels.
  - Strict non-sending invariant: zero automated WhatsApp or SMS dispatch from NanjilBuilds.
- **Security Checks:**
  - Verify generic/shared RFQ links do not exist; verify external vendor A's signed token cannot submit under vendor B or directory vendor C.
  - Verify external builder vendor records do not appear in public `/api/v1/vendors` search results.
- **Tests:**
  - Distribution matrix tests (Model A, B, C), token tampering/cross-vendor rejection tests, and public vendor directory privacy leak checks.
- **Completion Criteria:** Both internal and external invited vendors obtain isolated identity-bound invitations without bypassing Task 4/9 invitation security.

---

## Phase 7 — Vendor Quotation Integration
- **Current Status:** **Proposed / Not Started**.
- **Dependencies:** Phase 6 complete.
- **Deliverables:**
  - Support guest vendor quotation submission via `/quote/[id]?t=...` for both NanjilBuilds and external invited vendors.
  - Server-side schema and validation support for vendor-editable fields (`unit_price_paise`, `tax_rate_bps`, `brand`, `delivery_paise`, `delivery_timeline`, `payment_terms`, `valid_until`, `remarks/notes`) while strictly locking builder-controlled fields (`material_name`, `quantity`, `unit`, specifications, delivery location).
  - `GET /api/v1/integrations/rfqs/{id}/quotes` exposing validated comparison matrix scoped strictly to the owning builder's integration key.
  - Preserve strict human approver gate: NanjilBuilds never auto-awards external or internal quotes.
- **Security Checks:**
  - Attempted payload tampering of line `quantity`, `unit`, or `material_name` rejected or overridden authoritatively from server `requirement_line_items`.
  - Invited guest vendor cannot inspect competitor quotes or trigger award/PO endpoints.
- **Tests:**
  - Server-side tampering tests (changing quantity/unit/adding extra line item in POST payload rejected), GST integer paise accuracy tests, and approver-only PO gating tests.
- **Completion Criteria:** External and NanjilBuilds vendors quote seamlessly onto the same RFQ, comparison sorts deterministically, and POs still require explicit builder approver confirmation.

---

## Phase 8 — Outbound Webhook Delivery, Signatures & Retries
- **Current Status:** **Proposed / Not Started**.
- **Dependencies:** Phase 7 complete (and Phase 2/3 `webhook_endpoints` + `webhook_deliveries`).
- **Deliverables:**
  - Transactional outbox emission (or post-commit reliable dispatch) for `rfq.created`, `quote.received`, and `rfq.completed` events.
  - Payload signing with `X-Nanjil-Timestamp` and `X-Nanjil-Signature: sha256=...` over `timestamp + "." + raw_body` using decrypted per-integration `webhook_secret`.
  - Asynchronous retry worker implementing schedule (`~1m, 5m, 30m, 2h, 12h`), `event_id` deduplication, failure status recording, manual resend endpoint, and test-ping endpoint.
  - Mandatory HTTPS validation for webhook URLs in production.
- **Security Checks:**
  - Verify HMAC verification fails if body or timestamp is altered or timestamp skew exceeds 5 minutes.
  - Verify webhook receiver errors (`500`, `404`, timeout) **never** roll back or delete stored quotations or RFQs.
- **Tests:**
  - Mock webhook receiver tests (valid signature accepted, tampered payload rejected, offline receiver triggers scheduled retries without losing stored quote, recovery succeeds on subsequent retry, manual resend works).
- **Completion Criteria:** Reliable, signed, non-blocking outbound delivery with full attempt auditability and zero quotation loss during downstream outages.

---

## Phase 9 — Builder Integration Settings UI
- **Current Status:** **Proposed / Not Started**.
- **Dependencies:** Phases 3, 6, and 8 backend endpoints ready.
- **Deliverables:**
  - Dedicated portal page: `Builder Portal → Settings → Integrations → API & Webhooks`.
  - Panels for: API Key Management (one-time secret reveal modal, prefix/timestamps, revoke/regenerate), Interactive Endpoint Reference, Webhook Configuration (HTTPS URL, signing secret display/rotate, event toggles, Test Webhook button, Enable/Disable integration), and Activity/Webhook Delivery Log with Manual Retry.
  - Consolidate/retire ad-hoc builder Amal modal once parity is confirmed.
- **Security Checks:**
  - RBAC check: non-builder roles (vendors, unauthenticated users) blocked from integration settings UI & APIs; API keys never persisted in `localStorage` or browser telemetry.
- **Tests:**
  - Frontend component/integration verification, TypeScript check (`tsc --noEmit`), and end-to-end UI test for key generation, copy-once behavior, webhook toggle, and log retry.
- **Completion Criteria:** Self-service builder configuration flow works end-to-end without manual DB credential seeding.

---

## Phase 10 — Amal Integration Testing
- **Current Status:** **Proposed / Not Started**.
- **Dependencies:** Phases 1–9 complete.
- **Deliverables:**
  - Full integration sandbox testing with Amal (Pratap Constructors staging adapter) covering: API key auth $\rightarrow$ requirement ingestion $\rightarrow$ `rfq.created` webhook $\rightarrow$ external WhatsApp link forwarding $\rightarrow$ mixed internal + external vendor quoting $\rightarrow$ live `quote.received` & `rfq.completed` webhooks $\rightarrow$ builder quote comparison & manual PO award.
  - Verification of legacy `/api/v1/amal/webhook/indent` migration/deprecation path if superseded.
- **Security Checks:**
  - Replay attack test (re-sending captured webhook request >5 minutes old rejected by Amal verifier spec); revoked key immediate rejection; cross-vendor signed link isolation.
- **Tests:**
  - Execution of full 5-item blueprint testing checklist against PostgreSQL staging + external test webhook receiver.
- **Completion Criteria:** Amal end-to-end staging pilot signed off cleanly with zero data duplication or security findings.

---

## Phase 11 — Generic Integration Documentation for Other Construction Applications
- **Current Status:** **Proposed / Not Started**.
- **Dependencies:** Phase 10 complete and production telemetry validated.
- **Deliverables:**
  - Public developer integration guide & OpenAPI schema reference for third-party construction ERPs (authentication, idempotency, webhook signature verification examples in Python/Node.js/Java/.NET, retry & replay guidelines, error reference).
  - Onboarding checklist verifying zero Amal-specific requirements or hardcoded assumptions.
- **Security Checks:**
  - Documentation review confirming zero hardcoded keys/secrets, mandatory HTTPS/HMAC rules, and clear separation of indents vs builder-approved POs.
- **Tests:**
  - Reference quickstart verification against a clean non-Amal test integration app on staging.
- **Completion Criteria:** Any registered builder ERP team can self-onboard using only the portal UI and developer documentation without engineering intervention.
