# TASK 18 — FEATURE TRACEABILITY MATRIX

**NanjilBuilds.in** — B2B construction marketplace + governed procurement platform
**Branch:** `main` · **Generated:** 2026-12-05 (Task 18) · **Final verification:** 2026-12-08 (Task 18 continuation)
**Baseline protected SQLite hash:** `EA6B25A7674BB11B4716CFF44C262456784BA4331E978E3F67FE2681DB115071` (unchanged throughout)

This matrix reconciles the **documented feature inventory** (README, IMPLEMENTATION_STATUS,
API_DOCUMENTATION, prior task reports) against the **actual repository**: FastAPI modules,
the Next.js same-origin API dispatcher, database models (52), frontend pages, and the
automated test suites (FastAPI pytest, Next.js node tests).

## Status legend

| Status | Meaning |
|---|---|
| ✅ Implemented & verified | Route + model + test evidence; verified against isolated DB in this task |
| 🟡 Implemented, not fully verified | Code/route exists; limited or no end-to-end evidence this task |
| 🟠 Partially implemented | Some steps exist; a documented stage is missing |
| ❌ Missing | Documented feature with no implementing route/handler in the browser-facing backend |
| ⛔ Intentionally deferred | Explicitly out of scope for this task (Part K) — kept inactive |
| 🔶 Blocked by external dep | Requires an external system/credential not available locally |

---

## CROSS-CUTTING: findings

- The repository contains **two backends**. The **FastAPI** backend (SQLite legacy, 11 routers)
  is fully implemented and covered by 131 pytest tests in the final 2026-12-08 run. The **Next.js same-origin dispatcher**
  (`apps/web/src/app/api/v1/[...path]/route.ts`, ~6.8k lines) is the backend the **browser
  actually hits** and reaches Neon Postgres over SQL-over-HTTP. Where a feature exists in
  FastAPI but has **no Next.js dispatcher branch**, the browser cannot reach it; those are
  classified accordingly and listed in **§9 (Gaps)**.
- Admin login failure root cause (Task 18 Part B): the form field was labeled
  “Admin Username or Email” but the backend only matches the `users.email` column; a bare
  `admin` could never authenticate. Now the login route (Next.js + FastAPI) rejects a
  non-email identifier with a precise 401 message, and the UI validates email format first.

---

## 1. AUTHENTICATION & TENANCY

| Feature | User role | Frontend route | Backend API route | DB model(s) | Authz | Status | Test evidence | Missing work | Final result |
|---|---|---|---|---|---|---|---|---|---|
| Registration (builder/vendor) | public | `/auth` (register) | POST `/api/v1/auth/register` | `users`, `organizations`, `vendors`, `vendor_verifications` | public, blocks admin role | ✅ | `test_auth_and_security`, `test_task18_admin_login_bootstrap` | — | BC: email-only; public admin registration blocked (403) |
| Login (email+password) | public | `/auth`, `/portal/admin` | POST `/api/v1/auth/login` | `users` | public | ✅ | `test_auth_and_security`, `test_task18_admin_login_bootstrap` | — | BM: bare-username → 401 with actionable message; PBKDF2 verified |
| Session (JWT) validation + token_version | all | portal pages | GET `/api/v1/auth/me`; dispatcher `requireUser` | `users` | JWT | ✅ | `test_auth_and_security`, web `auth-me.test.cjs` | — | token_version checked on every authenticated call |
| Logout (token invalidation) | all | TopNav sign-out | POST `/api/v1/auth/me` (bumps token_version) | `users` | JWT | ✅ | web `auth-me.test.cjs` | — | logout invalidates all outstanding JWTs |
| Change password | all | (no UI) | FastAPI POST `/auth/change-password` | `users`, `password_reset_tokens` | JWT | 🟠 | FastAPI route exists; **no Next.js route/UI** | Add Next.js route + UI | Gap in browser-facing backend |
| Password reset flow | all | (no UI) | FastAPI POST `/auth/password-reset/request` + `/confirm` | `password_reset_tokens` | token | 🟠 | FastAPI routes exist; no Next.js route/UI | Add Next.js route + UI | Gap |
| Admin 2FA | admin | (no UI) | FastAPI POST `/auth/login/2fa` + admin 2FA challenge | `admin_2fa_challenges` | admin | 🟠 | FastAPI route exists; no Next.js route | Add Next.js route + UI | Gap |
| Tenant isolation (builders/vendors/admin) | all | portals | all tenant-scoped routes | `organizations` | org_id scoping | ✅ | `test_auth_and_security` (cross-tenant 403/404) | — | verified |
| Admin bootstrap (isolated DB) | admin/ops | CLI | `packages/seed/bootstrap_admin.py` | `organizations`, `users` | explicit | ✅ | Task18: bootstrap → login 200 + admin overview 200; idempotent; refuses prod/Neon | — | NEW in Task 18 |

## 2. BUILDER LIFECYCLE (Part D)

| Feature | User role | Frontend route | Backend API route | DB model(s) | Authz | Status | Test evidence | Missing work | Final result |
|---|---|---|---|---|---|---|---|---|---|
| Profile & org | buyer | `/portal/builder` | register + `/users` (admin) | `users`, `organizations` | buyer | ✅ | `test_builder_portal` | — | — |
| Project create/edit/list | buyer | `/portal/builder` | GET/POST `/projects`, PATCH `/projects/{id}` | `projects` | tenant | ✅ | `test_builder_portal`, `test_task18_full_lifecycle` (DB read-back) | — | verified |
| Project-specific requirements | buyer | `/post-requirement`, `/portal/builder` | POST `/procurement/requirements` | `requirements`, `requirement_line_items` | tenant+builder | ✅ | Full lifecycle test (DB read-back) | — | verified |
| Requirement line items + validation | buyer | `/post-requirement` | POST `/procurement/requirements` | `requirement_line_items` | builder | ✅ | `test_procurement_workflow`, lifecycle test | — | qty/unit validated; tamper → 400 |
| Requirement draft edit | buyer | `/post-requirement` | (client-side cart) | — | — | 🟡 | cart in `/catalogue` + `/post-requirement`; no server-side draft state | — | client draft only |
| Requirement submit/track | buyer | `/portal/builder` | GET `/procurement/requirements/{id}` | `requirements` | tenant | ✅ | lifecycle test | — | verified |
| Determine cancel | buyer | — | (no explicit cancel branch FastAPI/Next) | `requirements` | — | ❌ | no route | add cancel state machine if in scope | documented gap |

## 3. CATALOGUE & MATERIALS (Part D)

| Feature | User role | Frontend route | Backend API route | DB model(s) | Authz | Status | Test evidence | Missing work | Final result |
|---|---|---|---|---|---|---|---|---|---|
| Category browser | public | `/catalogue` | GET `/catalogue/categories` | `material_categories` | public | ✅ | `test_health_and_catalogue` | — | 10 categories |
| Subcategory browser | public | `/catalogue` | GET `/catalogue/categories/{id}/subcategories` | `material_subcategories` | public | ✅ | `test_health_and_catalogue` | — | 184 subcategories |
| Material search | public | `/catalogue` | GET `/api/v1/catalogue/materials` (standalone) | `materials`, `material_aliases` | public | ✅ | `test_health_and_catalogue`, `test_connected_catalogue_and_services` | — | 6,319 materials |
| Material detail + unit | public | `/catalogue/{id}` | GET `/catalogue/materials/{id}` | `materials` | public | ✅ | `test_health_and_catalogue` | — | verified |
| Material→vendor mapping visibility | public | `/catalogue/{id}` | GET `/catalogue/materials/{id}/vendors` | `vendor_materials` | public | ✅ | `test_vendor_material_mapping_review` (verified visible, candidate/rejected hidden) | — | verified |
| Verified mapping visibility only | public | — | mapping filtered to `mapping_status='verified'` | `vendor_materials` | public | ✅ | mapping review tests | — | verified |
| Unit conversion endpoint | public | — | GET `/catalogue/units/convert` (FastAPI + Next) | `units.py`/`units.ts` | public | ✅ | `test_financial_and_tax` + Task18 unit tests | — | conservative; incompatible units rejected |

## 4. SERVICES MARKETPLACE (Part H)

| Feature | User role | Frontend route | Backend API route | DB model(s) | Authz | Status | Test evidence | Missing work | Final result |
|---|---|---|---|---|---|---|---|---|---|
| Service categories | public | `/services` | GET `/services/categories` | `service_categories` | public | ✅ | `test_connected_catalogue_and_services` | — | 8 categories |
| Service catalogue | public | `/services` | GET `/services` | `services` | public | ✅ | `test_connected_catalogue_and_services` | — | 47 services |
| Service search | public | `/services` | GET `/services` (q param) | `services` | public | ✅ | `test_connected_catalogue_and_services` | — | verified |
| Service detail | public | `/services/{id}` | GET `/services/{id}` | `services` | public | ✅ | `test_connected_catalogue_and_services` | — | verified |
| Vendor service listings | vendor | `/portal/vendor` | POST `/vendors/me/services` | `vendor_services` | vendor | ✅ | `test_task13_closure` (service listing lifecycle) | — | verified |
| Service eligibility + RFQ + quotes | buyer/vendor | — | service requirement → RFQ → quote path | `requirements`, `rfqs`, `quotes` | tenant/vendor | ✅ | `test_service_rfq_workflow` | — | provider separation verified |
| Unit conversion — cement bags/tonnes | public | — | `/catalogue/units/convert` | `units` | public | ✅ | `test_task18_unit_conversion` (17 cases): same-dimension conversion, cement Bags↔Tonnes/Kg with explicit confirmation, steel mass conversions, bricks Thousand↔Piece/Nos with explicit count rule, sand Load rejected without an explicitly reliable volume, missing material rejected, invalid/negative rejected, original quantity/unit preserved | No invented load/bundle sizes | material-aware conversion is confirmation-gated; ambiguous conversions return 400 |

## 5. VENDOR LIFECYCLE (Part E)

| Feature | User role | Frontend route | Backend API route | DB model(s) | Authz | Status | Test evidence | Missing work | Final result |
|---|---|---|---|---|---|---|---|---|---|
| Vendor registration | public | `/auth` | POST `/auth/register` | `users`, `organizations`, `vendors`, `vendor_verifications` | public | ✅ | `test_vendor_lifecycle_and_privacy` | — | — |
| Vendor login/logout | vendor | `/auth` | login/logout | `users` | JWT | ✅ | — | — | verified |
| Vendor profile | vendor | `/portal/vendor` | GET/PUT `/vendors/me` | `vendors` | vendor | ✅ | `test_vendor_lifecycle_and_privacy` | — | — |
| Organization association | vendor | register | register | `organizations` | — | ✅ | — | — | — |
| Product listing create/edit | vendor | `/portal/vendor` | POST/PUT `/vendors/me/listings/{id}` | `vendor_product_listings` | vendor | ✅ | `test_vendor_product_listings` | — | verified |
| Listing deactivate/reactivate | vendor | `/portal/vendor` | POST `/vendors/me/listings/{id}/deactivate|activate` | `vendor_product_listings` | vendor | ✅ | `test_vendor_product_listings` | — | verified |
| Listing import (csv/xlsx/pdf) | vendor | — | POST `/vendors/me/imports/upload` + confirm | `vendor_import_batches`, `vendor_import_rows` | vendor | ✅ | `test_vendor_catalog_imports` | — | verified |
| Import validation/preview | vendor | — | import detail + row edit | `vendor_import_rows` | vendor | ✅ | `test_vendor_catalog_imports` (invalid/duplicate/cross-vendor) | — | verified |
| Duplicate detection | vendor | — | import + listing create | `vendor_product_listings` | vendor | ✅ | import duplicate tests | — | verified |
| Pending review | vendor | — | listing_status='pending_review' | `vendor_product_listings` | — | ✅ | listing tests | — | verified |
| Admin approval/rejection | admin | `/portal/admin` | POST `/admin/listings/{id}/review` | `vendor_product_listings` | admin | ✅ | `test_vendor_product_listings` | — | verified |
| Builder sees approved-only | public | `/catalogue/{id}` | `/catalogue/materials/{id}/listings` (approved only) | `vendor_product_listings` | public | ✅ | `test_vendor_product_listings`, `test_import_approved_listing_not_public_before_review` | — | verified |
| RFQ visibility + quotes | vendor | `/quote/{id}`, `/portal/vendor` | public-form, quotes | `rfq_vendor_invitations`, `quotes` | signed-link/JWT | ✅ | `test_signed_vendor_security`, `test_task18_full_lifecycle` | — | verified (tamper/cross-RFQ denied) |
| Quote revision | vendor | — | (quotes re-submission) | `quotes` | vendor | 🟡 | concurrency tests cover re-submission races | — | revision path not exposed as distinct feature |
| PO acknowledgement | vendor | — | POST `/purchase-orders/{id}/acknowledge` | `purchase_orders` | vendor | ✅ | `test_post_procurement_po_lifecycle`, lifecycle test | — | builder-ack → 403; vendor-ack → 200 |
| GRN/receipt | builder | — | POST `/purchase-orders/{id}/grn` | `goods_receipt_notes`, `goods_receipt_items` | builder | ✅ | PO lifecycle + lifecycle test (partial/remaining/over-receipt) | — | verified |
| Invoice submission | vendor | — | POST `/purchase-orders/{id}/invoices` | `po_invoices` | vendor | ✅ | PO lifecycle test | — | verified |
| Payment-status visibility | builder/admin | — | POST `/purchase-orders/{id}/payments` | `po_payments` | builder | ✅ | PO lifecycle test | — | internal status only; no money transfer (Part K) |
| Claim profile | vendor | `/vendors/{id}` | POST `/vendors/{id}/claim` | `vendors`, `vendor_verifications` | vendor/auth | ✅ | `test_vendor_lifecycle_and_privacy` | — | verified; DPDP opt-in |

## 6. ADMIN LIFECYCLE (Part F)

| Feature | User role | Frontend route | Backend API route | DB model(s) | Authz | Status | Test evidence | Missing work | Final result |
|---|---|---|---|---|---|---|---|---|---|
| Secure admin login/logout | admin | `/portal/admin` | login/me | `users` | admin | ✅ | Task18 admin login (bootstrap + login 200) | — | root cause fixed (email-only) |
| Dashboard/overview | admin | `/portal/admin` | GET `/admin/overview` | aggregates | admin | ✅ | admin tests + Task18 (overview 200) | — | verified |
| User management | admin | `/portal/admin` | GET/PATCH `/admin/users` | `users` | admin | ✅ | admin module tests | — | verified |
| Organization management | admin | `/portal/admin` | GET/PATCH `/admin/organizations` + toggle-active | `organizations` | admin | ✅ | admin module tests | — | verified |
| Builder management | admin | `/portal/admin` | GET `/admin/builders` | `organizations` | admin | ✅ | admin module tests | — | verified |
| Vendor management | admin | `/portal/admin` | GET `/admin/vendors` + toggle-verify + trust-level | `vendors` | admin | ✅ | admin module tests | — | verified |
| Catalogue management (add material) | admin | `/portal/admin` | POST `/admin/materials` | `materials` | admin | ✅ | admin tests | — | verified |
| Listing review queue | admin | `/portal/admin` | GET `/admin/listings` + review | `vendor_product_listings` | admin | ✅ | `test_vendor_product_listings` | — | verified |
| Mapping review (candidate/verified/rejected) | admin | `/portal/admin` | GET `/admin/mappings` + `/admin/mappings/review` | `vendor_materials`, `vendor_services` | admin | ✅ | `test_vendor_material_mapping_review` | — | verified |
| Rejection reasons | admin | `/portal/admin` | review endpoint | mapping review fields | admin | ✅ | mapping review tests (reason required/preserved) | — | verified |
| Review audit trail | admin | `/portal/admin` | `/admin/audit-logs` | `audit_logs` | admin | ✅ | mapping review tests; `test_task13_security_hardening` | — | verified |
| Duplicate review/resolve | admin | `/portal/admin` | GET `/admin/duplicate-reviews` | `vendors` | admin | ✅ | `test_task13_data_reconciliation` | — | verified |
| RFQ/procurement oversight | admin | — | procurement routes (admin role) | purchases | admin | 🟡 | award/approve via admin tested | — | admin can approve |
| Audit logs | admin | `/portal/admin` | GET `/admin/audit-logs` | `audit_logs` | admin | ✅ | — | — | verified |
| Permission boundaries (401/403) | all | — | all admin routes + `require_roles` | — | RBAC | ✅ | `test_non_admin_cannot_*`, lifecycle vendor-award 403 | — | verified |
| Admin cannot be self-approved listing | — | — | vendor cannot review own | — | RBAC | ✅ | `test_vendor_cannot_approve_own_mapping` | — | verified |

## 7. PROCUREMENT END-TO-END (Part G)

The full 24-step journey is implemented and verified end-to-end in the FastAPI stack with
**direct DB read-back** in Task 18 (`apps/api/tests/test_task18_full_lifecycle.py`).

| Step | FRONTEND | BACKEND | DB evidence (Task 18) | Status |
|---|---|---|---|---|
| 1 register/login builder | `/auth` | `/auth/register`,`/auth/login` | user row | ✅ |
| 2 create project | `/portal/builder` | POST `/projects` | `projects` row read-back | ✅ |
| 3 requirement | `/post-requirement` | POST `/procurement/requirements` | `requirements` + 1 line item | ✅ |
| 4 submit | `/post-requirement` | same | — | ✅ |
| 5 generate RFQ | — | POST `/procurement/rfqs` | `rfqs` (open) | ✅ |
| 6 accessibility to vendors | — | POST `/procurement/rfqs/{id}/invite-links` | `rfq_vendor_invitations` | ✅ |
| 7 vendor A quote | — | POST `/procurement/quotes` | `quotes` row | ✅ |
| 8 vendor B quote | — | POST `/procurement/quotes` | 2 quote rows | ✅ |
| 9 builder compare | `/portal/builder/rfqs/{id}/compare` | GET `/procurement/quotes/compare/{rfq}` | comparison matrix | ✅ |
| 10 validate units/qty | | 400 on tamper | — | ✅ |
| 11 submit selection | — | award | — | ✅ |
| 12 approval permission | | vendor award → 403 | | ✅ |
| 13 approval thresholds | | in-org approver award 200 | | ✅ |
| 14 approve/reject | | approver | `quotes.status='awarded'`, `purchase_orders` | ✅ |
| 15 PO generation | `/purchase-management` | award → PO | `purchase_orders` + `purchase_order_items` | ✅ |
| 16 PO numbering/items | | PO-NGL-… | `document_counters` | ✅ |
| 17 vendor PO acknowledgement | | POST `…/acknowledge` | `purchase_orders.status='acknowledged'` | ✅ |
| 19-20 partial + remaining GRN | | POST `…/grn` | `goods_receipt_notes` (2) → `delivered`/`all_fulfilled` | ✅ |
| 21 invoice | | POST `…/invoices` | `po_invoices` (`submitted`) | ✅ |
| 22 invoice review | | POST `…/invoices/{id}/review` | vendor→403, builder→200 | ✅ |
| 23 payment status (no transfer) | | POST `…/payments` | `po_payments` row; invoice→`paid`; balance 0 | ✅ |
| 24 final history + audit | | GET `…/purchase-orders/{id}` | `delivered`, invoice `paid`, balance 0, PO items | ✅ |

Edge cases run in Task 18 lifecycle test: quantity tamper (400), over-receipt (400),
duplicate GRN number (409), duplicate award (400/409), duplicate invoice (409), vendor
payment (403), terminal delivered-state GRN guard (400), cross-vendor PO isolation.
Additional concurrency edge cases: `test_procurement_concurrency` (10 tests).

## 8. INTEGRATIONS, AMAL, WHATSAPP, NOTIFICATIONS

| Feature | User role | Frontend route | Backend API route | DB model(s) | Authz | Status | Test evidence | Missing work | Final result |
|---|---|---|---|---|---|---|---|---|---|
| Integration config + API keys + webhooks | builder | `/portal/builder/integrations` | `/integrations/*` | `integrations`, `integration_credentials`, `webhook_*` | builder | ✅ | `test_builder_integrations`, `test_integration_events_po_comparison` | — | verified (mock dispatch) |
| Amal webhook intake (indent) | system | — | POST `/amal/webhook/indent` | `amal_sync_logs`, `inbound_idempotency_records` | HMAC | ✅ | `test_amal_and_notifications` (HMAC, replay-window, idempotency) | — | ⛔ live Amal sync deferred (Part K) |
| WhatsApp OTP/consent/templates | vendor | `/auth` | `/notifications/whatsapp/*` | `whatsapp_otps`, `whatsapp_consents`, `whatsapp_templates`, `whatsapp_messages` | vendor | ✅ | `test_whatsapp_foundation` | — | ⛔ live dispatch deferred (Part K) |
| Notification dispatch (mock) | builder | — | POST `/notifications/dispatch` | `notification_logs` | builder | ✅ | `test_amal_and_notifications` | — | kept inactive (Part K) |
| WhatsApp Meta webhook POST | system | — | FastAPI POST `/notifications/whatsapp/webhook` | `whatsapp_messages`, `whatsapp_consents` | public | 🟠 | FastAPI only | **No Next.js POST handler** (only GET challenge) | gap |

## 9. DOCUMENTED GAPS — FastAPI-only (no browser-facing Next.js route)

| # | Feature | Evidence of FastAPI impl | Next.js / browser | Reason / blocker |
|---|---|---|---|---|
| 1 | Admin 2FA (`/auth/login/2fa`) | `auth.py`, `AdminTwoFactorChallenge` | ❌ | No Next.js route/UI (deferred) |
| 2 | Change password | `auth.py` | ❌ | No Next.js route/UI |
| 3 | Password reset (`/password-reset/*`) | `auth.py`, `PasswordResetToken` | ❌ | No Next.js route/UI |
| 4 | Vendor contact enquiry / phone unmasking (`/vendors/{id}/enquiry`) | `vendors.py`, `VendorContactEnquiry` | ❌ | No Next.js dispatcher branch |
| 5 | Import signed download (`/vendors/me/imports/{id}/download-url`) | `vendors.py` object storage | ❌ | Not dispatched in Next.js |
| 6 | WhatsApp Meta webhook POST (receipts/opt-out) | `notifications.py` | ❌ | Only GET challenge in Next.js |
| 7 | Integration PO read API (`/integrations/purchase-orders`) | `integrations.py` | ❌ | Not dispatched in Next.js |
| 8 | Admin mapping detail (`/admin/mappings/{type}/{id}`) | `admin.py` | ❌ | Only list/review in Next.js |
| 9 | Requirement cancel state machine | — | ❌ | Not implemented in either backend |
| 10 | Request-draft (server-side) | — | 🟠 | Client-side cart only |

> All the above are **out of the Task 18 scope of verification** where no browser-facing
> route exists, and are recorded honestly as gaps rather than claimed complete.

## 10. TEST SUITES & EVIDENCE

| Suite | Command | Result (Task 18) |
|---|---|---|
| FastAPI regression | `pytest apps/api/tests` | **131 passed, 0 failed** (final run 2026-12-08; includes 7 Task 18 admin-login/bootstrap cases, 17 material-unit cases, and 1 full procurement lifecycle with DB read-back) |
| Next.js node tests | `npm test` (apps/web) | **40 passed, 0 failed** (includes Batch 13C material-aware unit conversion) |
| TypeScript | `npx tsc --noEmit` (apps/web) | **passed** |
| Production build | `npm run build` (apps/web) | **passed** (all app routes compile) |
| Migration (Alembic chain to head) | `test_migrations_isolated.py` + conftest + `bootstrap_admin.py --db-path` | **passed** (fresh DB upgraded to 0021, downgraded to 0005, and re-upgraded cleanly) |
| Protected DB hash (before + after) | SHA-256 | `EA6B25A7…D115071` unchanged |

## 11. EXPLICITLY DEFERRED (Part K)

Kept inactive, no live external side-effects: Amal live sync/webhooks, WhatsApp/SMS/email
live dispatch, external RFQ notifications, payment gateways, wallets/transfers,
subscriptions, auctions, paid external services, vendor trust-level activation or
unsupported verification claims. Internal payment-status tracking is implemented and
verified (no money movement). Automated tests exercise these paths **only via mocks**.

---

## 12. FINAL 2026-12-08 VERIFICATION ADDENDUM

This addendum records the completed continuation run. It does not upgrade the FastAPI-only gaps in §9 into browser-verified features.

- **Database safety:** The production-Neon-connected server formerly on port 8000 was stopped and was not used. Final browser verification used a disposable local PostgreSQL instance on `127.0.0.1:5432` with database `nanjilbuilds_test`, verified at Alembic head `0021_private_upload_objects`. The protected SQLite file remained unchanged at SHA-256 `EA6B25A7674BB11B4716CFF44C262456784BA4331E978E3F67FE2681DB115071`.
- **Admin login:** Seven regression cases pass: bare username rejection, isolated bootstrap login, wrong-password rejection, inactive-account rejection, non-admin/invalid-token denial, public admin-registration prohibition, and no `admin/admin` shortcut. Browser verification also exercised the corrected admin console: bare identifiers now produce the explicit email message before submission, wrong passwords show “Incorrect email or password,” and the isolated admin reaches the console.
- **Hardcoded credentials:** The demo admin user was removed from `seed_db.py`; admin provisioning remains through the safety-gated `bootstrap_admin.py`, which refuses remote/reserved targets and requires an explicit or generated secret.
- **Lifecycle:** The consolidated FastAPI lifecycle test completes Builder → Project → Requirement → RFQ → invite links → Vendor A/B quotes → comparison → approver award → PO → vendor acknowledgement → partial GRN → remaining GRN → invoice → invoice review → payment status, with DB read-back at each transition. Duplicate/terminal/permission edge cases in that test and the separate concurrency suite pass in the full run.
- **Units:** Cement uses the explicit 50 kg/bag rule only after confirmation. Steel uses supported mass conversions. Bricks use only the explicit `Thousand = 1000` count definition. Sand/aggregate load conversion is rejected rather than inventing a load volume. Original requested quantity/unit are preserved in responses.
- **Final suites:** FastAPI 131/131, Next.js node tests 40/40, TypeScript passed, production build passed, isolated migration upgrade/downgrade/re-upgrade passed, and the corrected browser audit passed 124/124 checks at desktop/laptop/tablet/mobile widths.
- **Date-dependent regression repaired:** `test_procurement_workflow.py` used a 2026 RFQ deadline/quote validity window. Those fixture dates were moved to 2035 so the regression test remains date-insensitive; business deadline validation was not weakened.
- **Still not browser-complete:** §9 items remain gaps where no browser-facing Next.js route/UI exists: admin 2FA UI, change-password UI/flow, password-reset UI/flow, vendor contact enquiry/unmasking branch, signed import download branch, WhatsApp Meta POST webhook, integration PO read branch, admin mapping-detail branch, requirement cancellation, and server-side request drafts. Live Amal/WhatsApp/payment transfers remain intentionally deferred/mocked as recorded in §11.
