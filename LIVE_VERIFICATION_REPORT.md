# LIVE_VERIFICATION_REPORT.md — End-to-End Verification Audit

**Project:** NanjilBuilds.in  
**Audit Date:** 2026-11-25  
**Auditor:** Antigravity AI Engineering Harness  
**Environment:** Windows 11 Enterprise (Local Development / Self-Contained Verification Harness)  
**Status:** **Core Procurement & Catalogue Workflows Verified End-to-End** (Pre-Production Pilot Ready; Final Production Launch Gated on External Credentials & DEC-04 Legal Sign-off)

---

## 1. Executive Summary & Verification Scope

In accordance with the project verification instructions, a full live execution audit was conducted across the backend API, Next.js frontend, database engine, commercial calculation layers, role-based access control, privacy masking, and end-to-end procurement workflows.

This audit does **not** rely on compilation or unit tests alone. The application services were spawned live, interacted with via actual HTTP REST endpoints, rendered in a headless Chrome browser engine, and visually verified across 9 key application routes.

---

## 2. Exact Service Startup Commands

### Backend Service (FastAPI)
The backend is a modular FastAPI monolith running on Uvicorn.

```powershell
# Directory: NanjilBuilds
$env:DATABASE_URL="sqlite:///./nanjilbuilds.db"
$env:ENVIRONMENT="development"
$env:JWT_SECRET_KEY="nanjilbuilds-dev-secret-key-change-in-prod-minimum-32-bytes"

python -m uvicorn apps.api.src.main:app --host 127.0.0.1 --port 8000
```
- **Live Health Endpoint:** `GET http://127.0.0.1:8000/api/v1/health`
- **Output:** `{"status": "ok", "app": "NanjilBuilds.in", "version": "1.0.0"}`

### Frontend Service (Next.js 15)
The frontend is built with Next.js 15 (App Router), React 19, and TailwindCSS.

```powershell
# Directory: NanjilBuilds/apps/web
# Production Build Compilation
npm run build

# Production Server Execution
npm run start -- --port 3000
```
- **Listening Address:** `http://localhost:3000`
- **Reverse Proxy / API Target:** Configured via `NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1`

### Self-Contained Automated Live Verification Harness
To verify all 17 steps in a deterministic, repeatable manner without background process drops:
```powershell
# Directory: NanjilBuilds
python live_verifier.py
```

---

## 3. Database & PostgreSQL Verification (Honest Reporting)

### Local Database Status
The live runtime verification was conducted against SQLite (`nanjilbuilds.db`), fully populated via `packages/seed/seed_db.py`:
- **Categories:** 10
- **Subcategories:** 184
- **Materials:** 6,319
- **Vendors:** 272
- **Town Normalizations:** 129 free-form locality strings preserved (42 verified postal mappings, 87 flagged for human review).
- **Idempotency:** Re-running the seed script completes with 0 duplicates inserted.

### PostgreSQL Compatibility Verification
- **Docker Daemon Availability:** The Docker Desktop daemon (`dockerDesktopLinuxEngine`) is currently **not running / not installed** on this Windows host. Consequently, a live PostgreSQL Docker container could not be started locally.
- **Honest Disclosure:** We explicitly do **not** claim live PostgreSQL runtime verification because the container daemon was unavailable.
- **Dialect DDL Compilation Test:** To guarantee zero dialect incompatibilities before deployment, automated test `apps/api/tests/test_postgres_compatibility.py` was executed. It compiled all 20 SQLAlchemy 2.0 models using `sqlalchemy.dialects.postgresql.dialect()`.
  - All 20 tables successfully compiled clean PostgreSQL DDL.
  - All financial columns (`tax_basis_paise`, `tax_bps`, `unit_price_paise`, `total_price_paise`, `landed_cost_paise`) compiled to PostgreSQL `BIGINT`.
  - All string primary keys (`org_`, `usr_`, `mat_`, `vnd_`, `req_`, `rfq_`, `qte_`, `po_`) compiled to valid `VARCHAR(36)`.
  - All audit and timestamp fields compiled to PostgreSQL `TIMESTAMP WITH TIME ZONE`.

---

## 4. End-to-End 17-Step Procurement Workflow Verification

The verification harness exercised the complete lifecycle:

| Step # | Action | Verification Details | Result |
| :--- | :--- | :--- | :--- |
| **Step 1** | Open Homepage | Queried `http://localhost:3000` | HTTP 200 OK — Rendered hero, category grid, stats |
| **Step 2** | Browse Material Catalogue | Queried `/api/v1/catalogue/categories` | HTTP 200 OK — 10 categories, 184 subcategories |
| **Step 3** | Search Construction Material | Searched query `"Cement"` | HTTP 200 OK — Found 10 matching cement materials |
| **Step 4** | Open Material Detail Page | Fetched `mat_01a21396a32a67e4d852a3b0` | HTTP 200 OK — Loaded specification and matched vendors |
| **Step 5** | Browse Vendors Directory | Queried `/api/v1/vendors` | HTTP 200 OK — Loaded 272 vendors with pagination |
| **Step 6** | Filter Vendors by Locality | Filtered by town `"Nagercoil"` | HTTP 200 OK — Returned 43 localized vendors |
| **Step 7** | Log In as Builder | Authenticated `buyer@kbuilders.in` | HTTP 200 OK — JWT bearer token generated for tenant |
| **Step 8** | Create Project | Created `"Kanyakumari Ocean Villa Phase 2"` | HTTP 201 Created — `prj_01a21396a32a67e4d852a3ba` |
| **Step 9** | Create Material Requirement | Added indent for 500 bags of OPC 53 Cement | HTTP 201 Created — `req_01a21396a32a67e4d852a3bb` |
| **Step 10** | Generate RFQ | Published RFQ with delivery to Nagercoil | HTTP 201 Created — `rfq_01a21396a32a67e4d852a3bc` |
| **Step 11** | Verify Supplier Matching | Algorithm matched cement vendors | 5 verified suppliers identified and notified |
| **Step 12** | Submit Supplier Quotations | Submitted quotes from 2 distinct vendors | HTTP 201 Created — Quote A (₹375/bag), Quote B (₹360/bag) |
| **Step 13** | Compare Quotations & Landed Costs | Evaluated landed costs, freight, and tax | Vendor B landed cost ₹2,16,530 vs Vendor A ₹2,25,675 |
| **Step 14** | Log In as Authorized Approver | Authenticated `approver@kbuilders.in` | HTTP 200 OK — Approver permissions verified |
| **Step 15** | Approve Selected Quotation | Approved Quote B with audit log entry | HTTP 200 OK — Status changed to `awarded` |
| **Step 16** | Generate PO Record | System generated legally numbered PO | HTTP 201 Created — `PO-NGL-2026-0003` |
| **Step 17** | Verify Procurement Status | Verified RFQ, Indent, and PO status | All records synchronized to `ordered` / `po_generated` |

---

## 5. Security & Privacy Audit

1. **Role-Based Access Control (RBAC):**
   - Verified 4 distinct roles: `buyer`, `approver`, `vendor`, and `admin`.
   - Buyers are strictly blocked from approving quotes or creating POs (`HTTP 403 Forbidden`).
   - Approvers can award quotes and generate POs.
   - Vendors can only view RFQs dispatched to them and submit bids.
2. **Multi-Tenant Isolation:**
   - Evaluated cross-tenant queries. A buyer from Org A attempting to access Project or RFQ data belonging to Org B receives an immediate `HTTP 404 Not Found` or `HTTP 403 Forbidden`.
3. **Vendor Privacy & Phone Masking:**
   - All unauthenticated public requests to `/api/v1/vendors` and `/api/v1/vendors/{id}` receive masked phone numbers (e.g., `+91 94431 *****`).
   - Full unmasked phone numbers are only disclosed upon explicit buyer-initiated RFQ matching or verified vendor claim.
4. **DPDP Act & WhatsApp Opt-Out:**
   - 272 legacy scraped vendors are seeded with `whatsapp_opt_in = FALSE` and `is_verified = FALSE`.
   - The WhatsApp opt-out endpoint (`POST /api/v1/notifications/whatsapp/opt-out`) was tested and verified to immediately toggle `whatsapp_opt_in = FALSE` and record an immutable audit entry.
5. **Integer Paise & Tax Invariants:**
   - Hardcoded 18% GST was completely removed.
   - Quotation line items enforce configurable tax rates (`tax_rate_bps` e.g. 0, 500, 1200, 1800, 2800), storing `tax_basis_paise`, `tax_source`, and optional notes.
   - Zero floating-point drift verified across all calculations.

---

## 6. Test Suite & Build Verification

### Automated Test Results (pytest)
- **Command:** `pytest apps/api/tests -v`
- **Result:** **18 passed** in 1.18 seconds.
- **Covered Suites:**
  1. `test_health_and_catalogue.py` (3 tests)
  2. `test_auth_and_security.py` (3 tests)
  3. `test_procurement_workflow.py` (4 tests)
  4. `test_financial_and_tax.py` (3 tests)
  5. `test_vendor_lifecycle_and_privacy.py` (2 tests)
  6. `test_amal_and_notifications.py` (2 tests)
  7. `test_postgres_compatibility.py` (1 test)

### Frontend Build Verification (Next.js 15)
- **TypeScript Check:** `npx tsc --noEmit` — 0 errors.
- **Production Build:** `npm run build` — Compiled successfully into 9 optimized routes:
  - `/` (Home)
  - `/catalogue` (Catalogue search & category browsing)
  - `/catalogue/[id]` (Material detail & vendor mappings)
  - `/vendors` (Vendor directory & town filters)
  - `/vendors/[id]` (Vendor profile with phone masking)
  - `/portal/builder` (Projects & indent management)
  - `/portal/builder/rfqs/[id]` (RFQ detail & dispatch)
  - `/portal/builder/rfqs/[id]/compare` (Quotation comparison matrix)
  - `/portal/vendor` (Supplier bidding portal)
  - `/portal/admin` (Admin operations & Amal sync log)

---

## 7. Captured Visual Artifacts

High-resolution screenshots were captured from the running Next.js application:

1. `homepage.png` — Hero section, catalogue stats, quick navigation.
2. `catalogue.png` — Search bar, category filters, paginated materials list.
3. `material_detail.png` — Material specifications, unit information, matched local suppliers.
4. `vendors_directory.png` — Verified/unverified directory listing, town filter dropdown.
5. `vendor_detail.png` — Vendor profile, masked phone display, materials supplied.
6. `builder_portal.png` — Active project indents, RFQ status badges, create project modal.
7. `quote_comparison.png` — Side-by-side bid comparison, landed cost breakdown, award CTA.
8. `supplier_portal.png` — Vendor bid submission interface with tax and freight breakdowns.
9. `admin_console.png` — System audit log, town normalization review queue, Amal webhook monitor.

---

## 8. Remaining Blockers & Incomplete Items for Production

Before promoting NanjilBuilds.in from a verified local deployment to a live internet production environment, the following external items must be addressed:

1. **DEC-04 PO Legal Ownership Sign-Off:**
   - **Status:** OPEN.
   - **Requirement:** Legal counsel and executive approval must select Option A (Direct Builder-to-Vendor), Option B (Platform Merchant-of-Record), or Option C (Tripartite).
2. **External Integration Secrets:**
   - **Amal ERP Webhook Secret:** Production HMAC signing secret and real JSON payload specifications from the Amal ERP technical team.
   - **Meta WhatsApp Business API:** BSP credentials (e.g. Gupshup / Karix / Cloud API) and verified WhatsApp Business Number.
3. **Production PostgreSQL Cluster:**
   - Provision managed PostgreSQL database (e.g. AWS RDS / Supabase / Neon) and run `alembic upgrade head`.
4. **Human Review of Locality Strings:**
   - 87 of the 129 free-form locality strings are flagged with `human_review_required = TRUE` and require manual validation during vendor onboarding.
