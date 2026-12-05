# TASK 12B — NanjilBuilds Full Implementation Verification and Vendor Lifecycle Audit

**Date:** 2026-12-03  
**Mode:** Strictly Read-Only Audit (no application code, migrations, tests, seed data, or database rows modified)  
**Repository:** `c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds`

---

## 1. Git, Database Safety, and Isolation Verification

- **Git Working Tree (`git status -s`):** `83` entries (`47` modified tracked files, `36` untracked files/directories from prior tasks including `TASK_*` reports, migrations `0006`–`0009`, `webhooks.py`, `integrations.py`, `services.py`, brand assets, and test suites). No files were altered or reverted during Task 12B except creating this verification report (`TASK_12B_IMPLEMENTATION_VERIFICATION.md`).
- **SQLite Reference Database (`nanjilbuilds.db`):**
  - Initial SHA-256: `EA6B25A7674BB11B4716CFF44C262456784BA4331E978E3F67FE2681DB115071`
  - Post-Test SHA-256: `EA6B25A7674BB11B4716CFF44C262456784BA4331E978E3F67FE2681DB115071`
  - **Result:** Untouched (`0` bytes modified).
- **Production Neon Isolation:** Production Neon was **never accessed**.
  - `pytest` uses `apps/api/tests/conftest.py` (`_TEST_TEMP_DIR` temp copy of `nanjilbuilds.db` with additive PRAGMA/DDL patched onto the disposable copy only, overriding `DATABASE_URL`, `DIRECT_URL`, `DATABASE_URL_UNPOOLED` to `sqlite:///...`).
  - `test_migrations_isolated.py` runs against a fresh `tempfile` SQLite DB.
  - `npm run build` and the local preview server (`127.0.0.1:3000`, `task-9549`) ran with `DATABASE_URL`, `POSTGRES_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_URL_NON_POOLING`, `NEON_DATABASE_URL`, and `NEON_POSTGRES_URL` overridden to `" "`.
  - PostgreSQL checks ran strictly read-only against `.env.postgres.test.local` targeting disposable local Docker PostgreSQL (`127.0.0.1:5432`, database `nanjilbuilds_test`, user `nb_test_user`).
- **Discrepancy Note on Vendor Counts Across Environments:**
  - `nanjilbuilds.db` (baseline schema `0005`, untouched) holds **272** vendors (which `test_health_and_catalogue.py::test_vendors_directory_and_privacy_gating` asserts against `conftest.py`'s isolated SQLite copy).
  - Disposable PostgreSQL (`nanjilbuilds_test`, migrated to `0009_builder_integrations`) holds **328** vendors (`323` combined CSV + `5` leads from `packages/seed/data/vendors.json`), alongside `6,319` materials and `47` services.

---

## 2. Feature Classification Summary

| Domain | Feature | Status | Verified Location / Evidence |
| :--- | :--- | :--- | :--- |
| **Vendor Auth** | Vendor registration & login | **Implemented** | `POST /api/v1/auth/register` (`auth.py:88-159`, `apps/web/src/app/api/v1/auth/register/route.ts:16-89`); `/auth` |
| **Vendor Profile** | Organization ownership & `Vendor` creation at signup | **Partial / Split** | Signup creates `Organization` (`vendor`) + `User` (`vendor_admin`) only — **no `Vendor` row** and no address/category capture. Next.js `resolveVendorForUser` (`[...path]/route.ts:393-415`) lazily inserts a stub `Vendor` row on `/vendors/me`; FastAPI `vendors.py` lacks `/vendors/me` and `/vendors/me/quotes`. |
| **Vendor Profile** | Profile edit & WhatsApp opt-in | **Partial** | `PUT /api/v1/vendors/{vendor_id}` (`vendors.py:224-274`); Next.js `PUT/PATCH /api/v1/vendors/me` and `/vendors/{id}`; `/portal/vendor` (`store` tab). Missing address/location capture at signup; unverified vendors receive masked `phone` in Next.js `getVendor`. |
| **Vendor Security** | Public vendor directory masking & claim guard | **Partial (Defect)** | Directory phone masking works (`is_verified` gate), **but** `POST /api/v1/vendors/{vendor_id}/claim` (`vendors.py:168-187`, `[...path]/route.ts:555-565`) is unauthenticated and does not verify or bind `org_id`. |
| **Vendor Catalog** | Vendor material listing, brand listing, manual entry | **Missing** | `VendorMaterialMapping` (`packages/db/models/vendor.py:80-96`) stores only `(vendor_id, material_id, mapping_status, mapping_source, vendor_unit, is_active, notes)` — **no brand, price, or delivery locations**, no self-service routes, and `/portal/vendor` (`vendor/page.tsx:39`) has only `rfqs \| store \| quotes` tabs. |
| **Vendor Import** | PDF / XLSX / XLS / CSV upload, validation, preview, confirm | **Missing** | `0` codebase matches for `openpyxl`, `xlsx`, `pypdf`, `pdfplumber`, `UploadFile`, or `multipart/form-data`. (`apps/web/src/lib/requirement-intake.ts` is builder-only line-item text/CSV parsing.) |
| **Admin Moderation** | Admin verification & mapping/duplicate review | **Partial (Parity Gap)** | FastAPI `admin.py` implements `/admin/verifications`, `/admin/verifications/{id}/review`, `/admin/vendors/{id}/toggle-verify`, `/admin/mappings`, `/admin/mappings/review`, `/admin/duplicate-reviews`. Next.js `[...path]/route.ts:3843` hardcodes `GET /admin/verifications` to `[]` and omits verification review. |
| **RFQ Distribution** | Verified invite-only RFQ access & signed links | **Implemented** | `list_rfqs` (`procurement.py:926-953`), `listRfqs` (`[...path]/route.ts:1426-1452`), `VendorInviteLinksPanel.tsx`. **Broadcast / all-eligible RFQ mode is Missing** (strict `RFQVendorInvitation` join + `is_verified` required). |
| **Connected Catalogue** | Normalized materials (`6,319`), codes, aliases (`290`), services (`47` across `8` groups) | **Implemented** | `packages/db/models/catalogue.py`, `services.py`, `catalogue.py`, migration `0008_connected_catalogue`, `/catalogue`, `/catalogue/[id]`, `/services`, `/services/[id]`. |
| **Catalogue Matching** | Strict verified mapping vs candidate fallback | **Partial** | `get_material_vendors` (`catalogue.py:127-230`) and `get_service_vendors` (`services.py:181-257`) distinguish `verified_mapping`, `candidate_mapping`, `subcategory_match`, `alias_match`, and `keyword_candidate`. PG has `0` `vendor_materials` and `82` candidate `vendor_services` (`0` verified), so material matching still relies on category/alias/keyword fallbacks. |
| **Services RFQ** | Service-specific RFQ intake (`service_id`, capacity, shift, workers) | **Partial** | Backend `RequirementLineItem.service_id` and `RequirementFormView.tsx:367` accept prefilled `service_id`, **but** `handleMaterialSearch` (`RequirementFormView.tsx:234-258`) only queries `/catalogue/materials` and has no service-specific UI fields. |
| **Builder API** | API keys (hashed), rate limit, idempotency, RFQ intake, revise, quotes | **Implemented** | `apps/api/src/modules/integrations.py`, `apps/web/src/app/api/v1/[...path]/route.ts:3801-3832`, `apps/web/src/lib/integrations.ts`, `/portal/builder/integrations`. |
| **Webhooks** | HMAC-SHA256 webhooks (`rfq.created`, `quote.received`, `rfq.completed`) & retries | **Implemented** | `apps/api/src/core/webhooks.py`, `WebhookEndpoint` / `WebhookDelivery`. `purchase_order.created` is **Missing** (and not falsely claimed). |
| **Quote Window** | Scheduled 15–60 min batch rate-comparison webhook timer | **Missing** | Immediate `quote.received` webhook carries comparison snapshot; no automatic delayed timer/scheduler exists yet. |
| **Post-Procurement** | Manual PO issuance, PO list/detail, PDF, status updates | **Implemented** | `award_quote`, `list_purchase_orders`, `get_po_detail`, `PATCH /procurement/purchase-orders/{po_id}/status` (`procurement.py:1850-2175`, `[...path]/route.ts:3174-3196`), `/purchase-management`. |
| **Post-Procurement** | Vendor PO acknowledgement & strict status transitions | **Missing (Defect)** | Both FastAPI and Next.js scope PO `GET`/`PATCH` by `PurchaseOrder.org_id == user.org_id` (unless `admin`), blocking suppliers from acknowledging their POs; no transition state machine enforces valid progression. |
| **Post-Procurement** | GRN, partial delivery quantities, invoices, payments | **Missing** | `0` codebase matches for `goods_receipt`, `grn`, `invoice_number`, `payment_status`. |

---

## 3. Detailed Code & Lifecycle Audit

### A. Vendor Lifecycle & Self-Service Portal

1. **Registration (`apps/api/src/modules/auth.py:88-159`, `apps/web/src/app/api/v1/auth/register/route.ts:16-89`, `apps/web/src/app/auth/page.tsx`):**
   - Accepts `email`, `password` (minimum length `4`), `full_name`, optional `phone`, and `org_name` (when registering as `vendor`).
   - Next.js `register/route.ts:55` ignores user-supplied `org_name` for vendors and creates `${fullName} Vendor Group`.
   - Creates `Organization` (`org_type="vendor"`) + `User` (`role="vendor_admin"`, `is_verified=False`). Does **not** create a `Vendor` record or capture business address, town, pincode, GST/registration details, or material/service categories.
2. **Vendor Organization Lookup & Storefront (`apps/api/src/modules/vendors.py:1-274`, `apps/web/src/app/api/v1/[...path]/route.ts:393-565`, `apps/web/src/app/portal/vendor/page.tsx:1-260, 780-932`):**
   - Next.js `resolveVendorForUser` lazily creates a `Vendor` row on first visit to `/vendors/me` or `/vendors/me/quotes` with placeholder defaults (`address="Nagercoil, Kanyakumari District"`, `town="Nagercoil"`, `pincode="629001"`, `whatsapp_opt_in=true`).
   - **FastAPI parity gap:** `apps/api/src/modules/vendors.py` exposes `GET /vendors`, `GET /vendors/{vendor_id}`, `POST /vendors/{vendor_id}/claim`, `POST /vendors/{vendor_id}/verification`, and `PUT /vendors/{vendor_id}`, but does **not** expose `/vendors/me` or `/vendors/me/quotes`.
   - **Vendor product catalogue & bulk import:** Entirely absent. Neither FastAPI nor Next.js exposes vendor-owned CRUD for materials/brands/prices or any file upload (`PDF`, `XLSX`, `XLS`, `CSV`) validation, parsing, preview, or confirmation endpoints.
3. **Security & Privacy Concerns Identified:**
   - **Unauthenticated `POST /api/v1/vendors/{vendor_id}/claim`:** In both `apps/api/src/modules/vendors.py:168-187` (`claim_vendor`) and `apps/web/src/app/api/v1/[...path]/route.ts:555-565` (`claimVendor`), the endpoint lacks `get_current_user` / `requireUser` authentication, allowing any unauthenticated caller to overwrite `contact_person`, `phone`, `whatsapp_opt_in`, and set `verification_status='pending'` on any vendor ID without binding `org_id`.
   - **Unprotected PO status transition logic:** `PATCH /api/v1/procurement/purchase-orders/{po_id}/status` (`procurement.py:2062-2081`, `[...path]/route.ts:3174-3196`) checks `org_id` membership (`admin` or builder `org_id`), not role (`approver`/`buyer`) or monotonic state transitions (e.g., `delivered` can be reverted to `acknowledged` or `cancelled`), while vendor orgs are blocked completely.
   - **Minimum password length of 4 characters:** Enforced in both `auth.py:104` and `register/route.ts:31`.

### B. Connected Catalogue, Services & Matching Rules

- **Models & Schema (`packages/db/models/catalogue.py:1-99`, `packages/db/models/vendor.py:55-116`):**
  - Material hierarchy: `Category`, `Subcategory`, `Material` (`material_code`, `grade_variant`, `is_active`), `MaterialAlias`.
  - Service hierarchy: `ServiceCategory`, `Service` (`service_code`, `provider_type`, `pricing_unit`, `rfq_details_prompt`, `is_active`).
  - Mappings: `VendorCategoryMapping`, `VendorAlias`, `VendorMaterialMapping` (`mapping_status` = `candidate | verified | rejected`), `VendorServiceMapping`.
- **Disposable PostgreSQL Counts (`nanjilbuilds_test`, revision `0009_builder_integrations`):**
  - `material_categories`: `10` | `material_subcategories`: `184` | `materials`: `6,319` | `material_aliases`: `290`
  - `service_categories`: `8` | `services`: `47`
  - `vendors`: `328` | `vendor_categories`: `331` | `vendor_aliases`: `180` | `vendor_services`: `82` | `vendor_materials`: `0`
- **Matching & UI Gaps:**
  - `get_material_vendors` (`catalogue.py:127-230`) merges explicit/candidate `VendorMaterialMapping` with `VendorCategoryMapping`, `VendorAlias`, and `Vendor.products_summary` keyword fallback. Similarly, `get_service_vendors` (`services.py:181-257`) merges `VendorServiceMapping` with Service/Equipment category + `products_summary` keyword fallback. Both annotate `verified_mapping` vs `candidate_mapping` vs fallback tiers cleanly, **but** materials currently have `0` `VendorMaterialMapping` rows in PostgreSQL so discovery relies on fallback tiers.
  - `RequirementFormView.tsx` (`234-258`, `651-709`) supports `service_id` only if prefilled externally; its line-item autocomplete only searches `/catalogue/materials`, labels line items as `Material Line Items`, and collects no service/rental metadata.

### C. Builder API & Webhooks (`Amal` / External Builders)

- **Authentication & Security (`integrations.py:62-148`):**
  - Management routes (`GET/PATCH /integrations/config`, `POST /integrations/api-keys`, `POST /integrations/api-keys/{key_id}/revoke`, `PUT /integrations/webhook`, `POST /integrations/webhook/test`, `POST /integrations/webhook/deliveries/{delivery_id}/retry`) require Builder/Admin JWT (`require_roles("buyer", "approver", "admin")`).
  - Inbound/polling API (`POST /integrations/requirements`, `POST /integrations/rfqs/{rfq_ref}/revise`, `GET /integrations/requirements/{req_ref}`, `GET /integrations/rfqs/{rfq_ref}`, `GET /integrations/rfqs/{rfq_ref}/quotes`) authenticates via `Authorization: Bearer <API_KEY>`, hashes with SHA-256 against `IntegrationCredential.api_key_hash`, checks `is_active` / `revoked_at` / `Integration.is_enabled`, and enforces `120` requests per `60s` sliding window in-process.
- **Webhook Security & Events (`webhooks.py:33-85, 296-431`):**
  - `WebhookEndpoint.signing_secret_encrypted` is encrypted at rest (`encrypt_webhook_secret` / `decrypt_webhook_secret`).
  - Outbound HTTP POSTs include `X-Nanjil-Timestamp`, `X-Nanjil-Signature` (HMAC-SHA256), `X-Nanjil-Event`, and `X-Nanjil-Event-Id`, with retry backoff metadata stored in `WebhookDelivery`.
  - `ALLOWED_WEBHOOK_EVENTS = {"rfq.created", "quote.received", "rfq.completed"}` (`integrations.py:59`); UI exposes `rfq.created` and `quote.received` (`/portal/builder/integrations/page.tsx:8-9`). `purchase_order.created` is **not** implemented or documented as supported.
  - **Idempotency & Revisions:** `POST /integrations/requirements` enforces `Idempotency-Key` via `InboundIdempotencyRecord` (`uq_inbound_idem_intg_key`) and creates Requirement + RFQ atomically without creating a PO. `POST /integrations/rfqs/{rfq_ref}/revise` creates a new RFQ revision linked via `parent_rfq_id`.

### D. Post-Procurement Lifecycle

- **Implemented (`procurement.py:1850-2175`, `[...path]/route.ts:3174-3250`, `apps/web/src/app/purchase-management/page.tsx`):**
  - Manual PO creation strictly on `POST /procurement/quotes/{quote_id}/award`.
  - PO list, detail, PDF generation (`GET /purchase-orders/{id}/pdf`), and status mutation (`PATCH /purchase-orders/{id}/status`, allowing `acknowledged`, `part_delivered`, `delivered`, `cancelled`, plus `issued` in Next.js) with `PO_STATUS_UPDATED` audit log entries.
- **Missing:** Vendor-side PO acknowledgement endpoint/UI, monotonic PO status transitions, Goods Receipt Notes (GRN), partial-delivery quantity accounting, invoice upload/matching, and payment status tracking.

---

## 4. Verification Command Results (Actual Final Outputs)

### Check 1 — FastAPI Backend Suite (`pytest apps/api/tests -v --tb=short`)
*(Executed with `BypassSandbox: true` because Windows `TestClient`/AnyIO portal sockets hang in sandbox; runs against `conftest.py` isolated temp SQLite copy of `nanjilbuilds.db`.)*

```text
============================= test session starts =============================
platform win32 -- Python 3.13.3, pytest-8.4.2, pluggy-1.6.0 -- C:\Users\Aswini_Ayappan\AppData\Local\Programs\Python\Python313\python.exe
cachedir: .pytest_cache
rootdir: C:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds
plugins: anyio-4.9.0, langsmith-0.4.4
collecting ... collected 44 items
...
apps/api/tests/test_vendor_lifecycle_and_privacy.py::test_vendor_claim_approval_and_verification_queue PASSED [100%]

====================== 44 passed, 331 warnings in 31.78s ======================
```
**Status:** **PASSED** (`44 passed, 0 failed, 0 skipped` on isolated SQLite). Note: FastAPI pytest suite does not hit PostgreSQL directly; PG DDL compatibility is checked via `test_postgres_compatibility.py` and isolated Alembic/PG checks below.

### Check 2 — Frontend TypeScript Check (`npx tsc --noEmit` in `apps/web`)
```text
Command exited with code 0. (No output)
```
**Status:** **PASSED** (`0` type errors).

### Check 3 — Frontend Security & Integration Tests (`node --test tests/security-regression.test.cjs tests/integration-catalogue.test.cjs` in `apps/web`)
```text
▶ Connected Catalogue, Unit Normalization & Builder Integrations
  ✔ normalizes kg to Kg (never Tonnes) and preserves service units (0.7864ms)
  ✔ queries Postgres for /catalogue/categories & /catalogue/materials with dbConfigured guard (5.3027ms)
  ✔ enforces PUT /vendors/{id} auth guard, webhook encryption/signing, idempotency & quote qty locking (13.1391ms)
✔ Connected Catalogue, Unit Normalization & Builder Integrations (20.1588ms)
▶ Next.js signing secrets & security regression suite
  ✔ fails closed when signing secrets are missing, short, or placeholders, and domain-separates invite keys (7.1571ms)
  ✔ blocks anonymous submissions, custom vendor creation, directory leaks, and cross-vendor impersonation (9.6904ms)
  ✔ preserves lifecycle timestamps across repeat visits and revisions and completes end-to-end PO PDF flow (20.5149ms)
  ✔ degrades safely when Alembic 0006 lifecycle columns are not yet present in PostgreSQL (1.66ms)
  ✔ enforces RFQ detail confidentiality, invite-only access, no name-claim, and RFQ status/deadline guards (8.6183ms)
✔ Next.js signing secrets & security regression suite (48.5367ms)
ℹ tests 8
ℹ suites 2
ℹ pass 8
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 3694.1984
```
**Status:** **PASSED** (`8/8` tests passed across `2` suites; source/static & unit verification tests).

### Check 4 — Next.js Production Build (`npm run build` in `apps/web`)
*(Sandbox failed transiently 3 times with `EPERM: operation not permitted, mkdir ...\.next\...`; retried cleanly with `BypassSandbox: true` and Neon env vars cleared.)*
```text
> nanjilbuilds-web@1.0.0 build
> next build

   ▲ Next.js 15.5.29
   - Environments: .env.local

   Creating an optimized production build ...
 ✓ Compiled successfully in 3.4s
   Linting and checking validity of types ...
   Collecting page data ...
 ✓ Generating static pages (19/19)
   Finalizing page optimization ...
   Collecting build traces ...
```
**Status:** **PASSED** (`exit code 0`, `19/19` static routes + dynamic API/portal routes built).

### Check 5 — Isolated Alembic Migration Round-Trip (`python test_migrations_isolated.py`)
```text
Testing migrations on fresh isolated DB: C:\Users\ASWINI~1\AppData\Local\Temp\tmp3vtgo59i.db
Running: alembic upgrade head...
SUCCESS: alembic upgrade head passed on fresh DB!
Tables created (36): ['active_rfq_line_item_claims', 'alembic_version', 'amal_sync_logs', 'audit_logs', 'document_counters', 'external_vendor_references', 'inbound_idempotency_records', 'integration_credentials', 'integrations', 'material_aliases', 'material_categories', 'material_subcategories', 'materials', 'notification_logs', 'organizations', 'projects', 'purchase_order_items', 'purchase_orders', 'quote_line_items', 'quotes', 'requirement_line_items', 'requirements', 'rfq_line_items', 'rfq_vendor_invitations', 'rfqs', 'service_categories', 'services', 'users', 'vendor_aliases', 'vendor_categories', 'vendor_materials', 'vendor_services', 'vendor_verifications', 'vendors', 'webhook_deliveries', 'webhook_endpoints']
alembic_version current revision: 0009_builder_integrations (expected head: 0009_builder_integrations)
Running: alembic downgrade 0005_add_active_rfq_claims...
SUCCESS: downgraded to 0005_add_active_rfq_claims!
Running: alembic upgrade head...
SUCCESS: re-upgraded to head and verified 0006 backfill!

ALL ISOLATED MIGRATION TESTS PASSED CLEANLY!
```
**Status:** **PASSED** (fresh SQLite `0001` -> `0009_builder_integrations` -> downgrade `0005` -> re-upgrade `0009`).

### Check 6 — Disposable Local PostgreSQL Read-Only Check & Local Preview Server
```text
PG_TARGET host=127.0.0.1 port=5432 db=nanjilbuilds_test user=nb_test_user
alembic_version = 0009_builder_integrations
material_categories = 10 | material_subcategories = 184 | materials = 6319 | material_aliases = 290
service_categories = 8 | services = 47
vendors = 328 | vendor_materials = 0 | vendor_services = 82 | vendor_categories = 331 | vendor_aliases = 180
integrations = 1 | integration_credentials = 1
webhook_endpoints = 0 | webhook_deliveries = 0 | inbound_idempotency_records = 0 | external_vendor_references = 0
rfqs = 0 | quotes = 0 | purchase_orders = 0
```
- **Local Dev Server (`http://127.0.0.1:3000`):** `GET /` -> `HTTP 200`, `GET /api/v1/health` -> `HTTP 200` (`{"status":"healthy","platform":"NanjilBuilds.in","environment":"development"}`).

---

## 5. Recommended Next Implementation Order

> [!NOTE]
> The full vendor self-service catalog + PDF/Excel import pipeline, service-specific RFQ UX, batch comparison scheduler, WhatsApp Business Cloud API transport, and full post-PO GRN/invoice/payment lifecycle span multiple phases and **cannot be completed in one day** while maintaining regression and security guarantees.

1. **Security & API Parity Hardening (Immediate Priority):**
   - Require authentication + ownership checks on `POST /api/v1/vendors/{vendor_id}/claim` in both FastAPI (`vendors.py`) and Next.js (`[...path]/route.ts`).
   - Add `/vendors/me` and `/vendors/me/quotes` in FastAPI (`vendors.py`), stop masking a vendor's own phone in `/vendors/me` (Next.js), and stop hardcoding `GET /admin/verifications` to `[]` in Next.js.
   - Strengthen minimum password validation (`>= 8` characters with proper complexity) and add vendor PO acknowledgement + monotonic `_ORDER_TRANSITIONS` checks.
2. **Vendor Registration & Storefront Completion:**
   - Collect business name, address, town, pincode, and categories during vendor registration and atomically create the `Vendor` row (`is_verified=False`, pending admin review) instead of relying on lazy defaults.
3. **Vendor Product / Brand Catalogue & File Import (`PDF / XLSX / XLS / CSV`):**
   - Extend `VendorMaterialMapping` (or add `VendorOffer` / `VendorMaterialListing` migration `0010`) with brand, unit price, tax/MOQ, and delivery locations.
   - Build manual add/edit/delete endpoints + `/portal/vendor` "My Products" UI, followed by server-side validated file upload (`CSV`/`XLSX`/`XLS` first, then `PDF` extraction) with an explicit preview-and-confirm step before saving.
4. **RFQ Eligibility & Service-Specific RFQ UX:**
   - Decide & implement `eligibility_mode` (`invite_only` vs `eligible_verified`) on `RFQ` while preserving `is_verified` and anti-impersonation guards.
   - Add `/services` search into `RequirementFormView.tsx` alongside service/equipment metadata (capacity, shift/duration, worker count, mobilization notes).
5. **Scheduled Comparison & Post-Procurement Completion:**
   - Add `quote_comparison_ready` / scheduled window webhook after configurable delay (e.g. 15–60 minutes) and `purchase_order.created` webhook if required by Amal.
   - Build GRN / partial delivery quantities, invoice recording, and payment tracking on top of `purchase_orders`, and wire live WhatsApp transport with opt-in/template auditing.
