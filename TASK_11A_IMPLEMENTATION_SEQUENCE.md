# Task 11A — Prioritized Gap Analysis and Implementation Sequence

**Audit Basis:** [TASK_11A_CONNECTED_CATALOGUE_AUDIT.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/TASK_11A_CONNECTED_CATALOGUE_AUDIT.md) and [TASK_11A_SCHEMA_AND_RELATIONSHIP_MAP.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/TASK_11A_SCHEMA_AND_RELATIONSHIP_MAP.md)  
**Scope:** Planning & Sequencing Only (Zero Implementation Applied)

---

## Part 1 — Prioritized Gap Analysis (Categories A–F)

### A. Already Implemented and Verified
- **Canonical Procurement Core & Concurrency Hardening:** `projects`, `requirements`, `requirement_line_items`, `rfqs`, `rfq_line_items`, `active_rfq_line_item_claims`, `rfq_vendor_invitations`, `quotes`, `quote_line_items`, `purchase_orders`, `purchase_order_items`, `document_counters`, `uq_purchase_orders_quote_id`, and invitation lifecycle timestamps (`0006` + `0007`, verified on PostgreSQL 16.14 in Task 10C / 10C-F).
- **Signed Vendor Invitation Security:** Per-RFQ identity-bound HMAC-SHA256 invite links (`/quote/{rfq_id}?t=...`), invitee-only RFQ access, unverified vendor phone masking, and no automatic WhatsApp/SMS dispatch ([security.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/core/security.py), [procurement.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/procurement.py)).
- **Hierarchical Material Tree Seed:** `10` categories, `184` subcategories, `6,319` materials with zero broken FKs in `nanjilbuilds.db` and `nanjilbuilds_test`.
- **Integer Paise & Basis-Points Tax Accounting:** Deterministic `BigInteger` paise money math across quotes and POs ([commercial.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/commercial.py)).

### B. Implemented but Incomplete
- **Material Catalogue Data & Next.js Routing:** All `6,319` materials have `unit = 'Unit'` and `spec = NULL`; `373` names repeat across subcategories; no `sku`/`material_code`, `is_active`, or alias table; Next.js `/catalogue/categories` and `/catalogue/materials` read static [catalogue.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/data/catalogue.json) instead of PostgreSQL and omit `/categories/{id}/subcategories`.
- **Vendor Directory & Coarse Category Mappings:** Only `1 / 272` vendors is verified (`vnd_0010`); `0` `vendors` rows have `org_id` linked; `vendor_categories` (`272` rows) has `9` unmatched subcategory strings (`37` vendors) and Mojibake `faade`; `vendor_aliases` (`180` rows) has `59` unmatched targets; `packages/seed/data/vendors.json` (`323`) differs from `nanjilbuilds.db` (`272`).
- **Amal Inbound Integration:** FastAPI [amal.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/amal.py) implements timestamped HMAC-SHA256 over raw body, but stores plaintext `secret_key` in `integration_credentials`, lacks DB-level `(org_id, external_indent_id)` uniqueness, leaks cross-tenant status on unauthenticated `GET /amal/status/{external_indent_id}`, uses non-savepoint `db.rollback()`, rejects decimal quantities, and does not create RFQs. Next.js `amalIndent` ([route.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts#L3201-L3292)) diverges completely (JWT auth instead of HMAC, wrong `amal_sync_logs.payload` column, no `qty > 0` check).
- **Procurement Line-Item Integrity:** `requirement_line_items.material_id` is nullable (`249/265` NULL); `quote_line_items.requirement_line_item_id` is nullable and never enforced server-side (`84/84` NULL in DB); `purchase_order_items.quote_line_item_id` lacks a DB FK; `nanjilbuilds.db` has `13` open RFQs (`43` line items) with `0` `active_rfq_line_item_claims` rows; `projects.project_code` is globally unique instead of per-org; Next.js `awardQuote` allows `buyer` role instead of `approver`/`admin`.
- **Unauthenticated `PUT /vendors/{id}`:** Both FastAPI and Next.js allow unauthenticated profile updates.
- **Unit Parsing:** [requirement-intake.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/lib/requirement-intake.ts#L26-L40) silently rewrites `kg` $\rightarrow$ `Tonnes` without conversion and rounds decimal quantities.

### C. Exists Only in Documentation or Frontend
- **Service Catalogue & Provider Counts:** [apps/web/src/app/services/page.tsx](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/services/page.tsx) hardcodes `6` service groups, `38` labels, and fabricated counts (`260` total providers) with zero DB tables or APIs.
- **Generic Builder Integration Framework ([BUILDER_INTEGRATION_FRAMEWORK.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md)):**
  - Hashed Bearer API keys (`nb_live_*`), integration management UI (`Settings → Integrations`), generic `POST/GET /api/v1/integrations/*` endpoints.
  - Outbound webhook configuration, encrypted `whsec_*` secrets, `webhook_deliveries` outbox & exponential retries (`1m, 5m, 30m, 2h, 12h`), `rfq.created`, `quote.received`, and `rfq.completed` events.
  - `external_vendor_references` (builder-private external vendor distribution without polluting `/vendors`).
  - `quote_line_items.brand` and `quotes.delivery_timeline` columns.

### D. Missing Entirely
- **Verified Material-to-Vendor (`vendor_materials`) & Service-to-Provider (`vendor_services`) Join Tables:** With provenance (`confirmed` vs `directory_candidate`), `is_active`, and supplier-specific UOM/MOQ/lead-time metadata.
- **Unit Normalization & Decimal Quantities:** `NUMERIC(18,4)` / decimal quantity support across requirements, quotes, and POs; canonical `units` & explicit `unit_conversions` rules; server-locked quote line-item units or explicit unit-conversion guard in quote comparison.
- **Material Aliases & Disambiguation Codes:** Canonical material codes/SKUs and material-level synonym mappings (`material_aliases`) to resolve external ERP item names unambiguously across the `373` duplicate names.
- **Service Schema & Pricing Models:** Persisted service categories, services, provider mappings, and commercial rate bases (`per_hour`, `per_day`, `per_shift`, `per_sqft`, `lump_sum`, `contract`).

### E. Requires Business Approval or Manual Verification
- **Catalog Unit & Spec Backfill:** Approving standard purchase units and specs for the `6,319` materials (e.g., whether cement defaults to `50 kg Bag`, blocks to `Nos` or `1000 Nos`, sand to `Cu.Ft` vs `Cum`), plus cleaning/merging the `373` duplicate material names and separating the `138` equipment/service-like rows.
- **Vendor Verification & Opt-In:** Physically/telephonically verifying the `271` unverified vendors, confirming actual product/service inventory (`37` mismatched subcategories + `5` unmapped vendors), and capturing explicit DPDP Act 2023 WhatsApp consent.
- **Builder Integration Business Rules (from [BUILDER_INTEGRATION_FRAMEWORK.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md)):** Confirming duplicate `Idempotency-Key` HTTP status (`409` vs `200`), real-time `quote.received` vs batch webhook cadence, and post-RFQ edit revision policy.
- **Data Governance for `combined_vendor_master_list.csv`:** Confirming import of the `54` new service/equipment/material research leads into live staging/production databases.

### F. Unsafe to Automate
- **Auto-Linking User Accounts to Directory Vendors:** Never automatically bind `User` accounts to `vendors` rows by business name or phone number; require verified claim review.
- **Assuming Category Membership = Stock Availability:** Never treat `vendor_categories` or `vendors.products_summary` keyword hits as verified material/service capability; surface as `candidate` only and never auto-dispatch external communications to unverified/non-opted-in vendors.
- **Arbitrary Fallback Vendor Invitations:** Remove the `ORDER BY is_verified DESC LIMIT 5` fallback in `invite_vendors_for_rfq(auto_match=True)` ([procurement.py:1230-1232](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/procurement.py#L1230-L1232), Next.js `route.ts:1791-1795`) — inviting irrelevant vendors leaks builder requirements.
- **Implicit Unit Conversions & Auto-Awarding Quotes:** Never convert ambiguous container units (`Load`, `Bucket`, `Lot`) without explicit SKU/vehicle capacity rules, never let `normalizeUnit()` silently rewrite `kg` to `Tonnes`, and **never auto-award quotes or auto-issue POs** without an explicit human `approver`/`admin` action.

---

## Part 2 — Smallest Safe Implementation Sequence (Stages 1–8)

Each stage builds strictly on verified invariants without duplicating pipelines or breaking existing concurrency guards:

### Step 1 — Material Catalogue Integration & Unification
- **Goal:** Make PostgreSQL `materials` the single source of truth with reliable identifiers, real units, and active status.
- **Minimal Changes:**
  - Switch Next.js `/api/v1/catalogue/categories` and `/materials` from [catalogue.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/data/catalogue.json) to PostgreSQL queries matching FastAPI, and implement `/catalogue/categories/{id}/subcategories` in Next.js.
  - Add minimal columns to `materials`: `material_code` (unique canonical code), `is_active` (bool), `default_unit`, and a lightweight `material_aliases` table; fix `requirement-intake.ts` `normalizeUnit("kg")` bug (`"kg"` stays `"kg"`!).
  - Populate real `unit` and `spec` values for high-volume categories first (Cement, Steel, Aggregates, Bricks/Blocks, Paint) after business sign-off, and upgrade `quantity` columns (`requirement_line_items`, `quote_line_items`, `purchase_order_items`) to `NUMERIC(18,4)` where decimals are needed (with integer paise rounding preserved).

### Step 2 — Service Catalogue Integration
- **Goal:** Replace hardcoded frontend service data with persisted service entities cleanly separated from physical materials.
- **Minimal Changes:**
  - Add `service_categories`, `services` (`service_code`, `pricing_unit` e.g. `hour|day|shift|sqft|job|contract`, `is_active`), and `requirement_line_items.service_id` (nullable FK alongside `material_id`, with `CHECK` ensuring at least one or custom description).
  - Replace hardcoded `SERVICE_GROUPS` and fake counts in [services/page.tsx](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/services/page.tsx) with DB-backed queries showing real verified vs directory counts.

### Step 3 — Verified Supplier Mapping & Directory Hygiene
- **Goal:** Distinguish confirmed material/service suppliers from unverified directory leads and fix auth leaks.
- **Minimal Changes:**
  - Lock down `PUT /vendors/{id}` in both FastAPI and Next.js to owning verified vendor org or `admin`.
  - Add `vendors.is_active` and `vendors.is_public_directory` (default `true` for directory vendors, `false` for builder-private external vendors).
  - Create explicit `vendor_materials` and `vendor_services` tables with `mapping_status` (`verified_confirmed` vs `candidate_imported`) and `is_active`; fix the `9` mismatched `vendor_categories`, `59` broken `vendor_aliases`, and Mojibake `faade` strings; remove the arbitrary `LIMIT 5` auto-invite fallback.

### Step 4 — Amal Inbound Material Requirements (Unified Builder Intake)
- **Goal:** Make Amal (and future builder apps) submit validated, idempotent requirements cleanly into one canonical schema.
- **Minimal Changes:**
  - Introduce generic `integrations` + hashed Bearer `integration_credentials` (`api_key_hash`, `key_prefix`, `last_used_at`, `revoked_at`) + `inbound_idempotency_records` (replacing/migrating `amal_sync_logs` and fixing Next.js's broken `payload` column insert).
  - Expose unified `POST /api/v1/integrations/requirements` and `GET /api/v1/integrations/requirements/{id}` (retaining legacy HMAC `/amal/webhook/indent` as an adapter during transition, and securing `GET /amal/status/{id}` with auth + `org_id`).
  - Scope `projects.project_code` uniqueness to `(org_id, project_code)`; resolve `material_id` / `service_id` via canonical code or verified alias without blocking valid custom line items; validate `quantity > 0` and explicit `unit`.

### Step 5 — Automatic RFQ Creation After Validation
- **Goal:** Atomically convert validated inbound builder requirements into open RFQs ready for vendor distribution.
- **Minimal Changes:**
  - Immediately after Step 4 validation & idempotency insert, run the concurrency-hardened atomic RFQ creation flow (`RFQ` + `RFQLineItem` + `ActiveRFQLineItemClaim` + `document_counters`) in one transaction across both FastAPI and Next.js.
  - Backfill `active_rfq_line_item_claims` for existing open RFQs (`13` RFQs / `43` items in local DB equivalents) before rollout.

### Step 6 — Vendor Quotation Collection (Internal + External)
- **Goal:** Let builders invite directory vendors, builder-private external vendors (`external_vendor_references`), or both via identity-bound signed links without automated messaging.
- **Minimal Changes:**
  - Extend `rfq_vendor_invitations` (supporting `vendor_source` + `external_vendor_ref_id` cleanly alongside `vendors.is_public_directory = false`).
  - Update `POST /quotes` in FastAPI and Next.js to **server-lock** `requirement_line_item_id`, `material_name`, `quantity`, and `unit` from the RFQ's `requirement_line_items` (rejecting client tampering) and add `quote_line_items.brand` + `quotes.delivery_timeline`.
  - Add decoupled transactional webhook outbox (`webhook_endpoints` + `webhook_deliveries`) emitting signed `rfq.created` (carrying external signed links for Amal to forward), `quote.received`, and `rfq.completed`.

### Step 7 — Builder-Side Comparison and Approval
- **Goal:** Give builders (and external ERPs via `GET /api/v1/integrations/rfqs/{id}/quotes`) accurate, unit-safe comparisons.
- **Minimal Changes:**
  - Key comparison matrix rows by `requirement_line_item_id` (not raw `material_name` string), validate unit parity across quotes (or convert only via explicit per-item rules), and unify Next.js `awardQuote` RBAC with FastAPI (`approver` or `admin` only, never `buyer` or automated external API).

### Step 8 — Purchase Order Creation After Builder Approval
- **Goal:** Issue exactly one immutable Purchase Order only after explicit human approval.
- **Minimal Changes:**
  - Reuse existing `award_quote_and_create_po` / `awardQuote` (`RFQ -> Requirement -> Quote` locking + `uq_purchase_orders_quote_id` + `document_counters`), add DB FK on `purchase_order_items.quote_line_item_id`, and emit an optional informational `po.issued` / status sync event without altering the human approval boundary.
